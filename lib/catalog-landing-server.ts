import "server-only"
import { unstable_cache } from "next/cache"
import { applyCatalogFilters } from "@/lib/catalog-page"
import { NEW_CATALOG_LANDINGS, type CatalogLanding } from "@/lib/catalog-urls"
import type { LandingSeoContext } from "@/lib/catalog-seo"
import { createPublicServerClient } from "@/lib/supabase/public-server"
import { withQueryTimeout } from "@/lib/supabase/query-timeout"

/**
 * Index rule for NEW landing pages (cosmetics + perfume/cosmetics sub-categories):
 * a page becomes indexable — own canonical, robots index, sitemap entry — only
 * when it has at least MIN_INDEXABLE_LANDING_LISTINGS active listings. Below that,
 * or when the count cannot be verified, it stays reachable but noindex and out
 * of the sitemap. The status follows inventory automatically (cache: 1 hour),
 * so no deploy is needed when a category fills up or empties.
 *
 * Topic pages launched with enough listings set `keepIndexedFrom`, a lower limit,
 * so normal sales do not flip them in and out of Google.
 *
 * Existing categories (INDEXABLE_CATALOG_CATEGORIES, incl. /catalog/perfume) are
 * NOT governed by this rule and keep their current SEO behaviour.
 */
export const MIN_INDEXABLE_LANDING_LISTINGS = 8

export function minIndexableListings(landing: CatalogLanding) {
  return landing.subcategory?.keepIndexedFrom ?? MIN_INDEXABLE_LANDING_LISTINGS
}

function landingFilters(landing: CatalogLanding): Record<string, string> {
  const filters: Record<string, string> = { category: landing.parent }
  if (landing.subcategory) filters[landing.subcategory.filterKey] = landing.subcategory.filterValue
  return filters
}

// One cheap HEAD count per landing per hour, shared by metadata, page and sitemap.
const getLandingInventories = unstable_cache(async (): Promise<Record<string, number>> => {
  const client = createPublicServerClient()
  const results = await Promise.all(NEW_CATALOG_LANDINGS.map(async (landing) => {
    const response = await withQueryTimeout(applyCatalogFilters(
      client.from("listings_catalog").select("id", { count: "exact", head: true }).eq("status", "active"),
      landingFilters(landing),
    ))
    if (response.error) throw new Error("catalog_landing_count_failed")
    return [landing.key, response.count ?? 0] as const
  }))
  return Object.fromEntries(results)
}, ["catalog-landing-inventory-v2"], { revalidate: 3600, tags: ["catalog-landing-inventory"] })

/** Inventory per landing key, or null when it cannot be verified (→ noindex everywhere). */
export async function loadLandingInventories(): Promise<Record<string, number> | null> {
  try {
    return await getLandingInventories()
  } catch (error) {
    console.warn("catalog_landing_inventory_unavailable", error instanceof Error ? error.message : "unknown")
    return null
  }
}

export async function getLandingSeoContext(landing: CatalogLanding | null): Promise<LandingSeoContext | undefined> {
  if (!landing) return undefined
  const inventories = await loadLandingInventories()
  return { inventory: inventories?.[landing.key], minInventory: minIndexableListings(landing) }
}

/** Landing paths that currently qualify for the sitemap. */
export async function getIndexableLandingPaths(): Promise<string[]> {
  const inventories = await loadLandingInventories()
  if (!inventories) return []
  return NEW_CATALOG_LANDINGS
    .filter((landing) => (inventories[landing.key] ?? 0) >= minIndexableListings(landing))
    .map((landing) => landing.path)
}
