import "server-only"

import { unstable_cache } from "next/cache"
import {
  duplicateCandidateGroups,
  resolveDuplicateCanonicals,
  type CanonicalCandidate,
} from "@/lib/listing-duplicates"
import { createAdminClient } from "@/lib/supabase/admin"
import { createPublicServerClient } from "@/lib/supabase/public-server"
import { withQueryTimeout } from "@/lib/supabase/query-timeout"

const LISTING_IMAGES_BUCKET = "listing-images"

type StorageListClient = {
  storage: {
    from: (bucket: string) => {
      list: (path: string, options?: { limit?: number }) => PromiseLike<{
        data: Array<{ name?: string; metadata?: Record<string, unknown> | null }> | null
        error: unknown
      }>
    }
  }
}

/** Photo hashes (storage eTags) per listing, read from the listing's own folder. */
export async function readListingPhotoHashes(
  client: StorageListClient,
  listings: Array<Pick<CanonicalCandidate, "id" | "seller_id">>,
): Promise<Map<string, Set<string>>> {
  const hashes = new Map<string, Set<string>>()
  await Promise.all(listings.map(async (listing) => {
    if (!listing.seller_id) return
    const { data, error } = await client.storage
      .from(LISTING_IMAGES_BUCKET)
      .list(`${listing.seller_id}/${listing.id}`, { limit: 100 })
    if (error || !Array.isArray(data)) return
    const tags = new Set<string>()
    for (const file of data) {
      const tag = file.metadata?.eTag
      if (typeof tag === "string" && tag.trim()) tags.add(tag.trim())
    }
    if (tags.size > 0) hashes.set(listing.id, tags)
  }))
  return hashes
}

async function loadDuplicateCanonicals(): Promise<Record<string, string>> {
  const result = await withQueryTimeout(
    createPublicServerClient().from("listings")
      .select("id, slug, seller_id, title, price, size_id, category_id, created_at")
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(5000),
  )
  if (result.error || !Array.isArray(result.data)) throw new Error("listing_duplicates_unavailable")

  const groups = duplicateCandidateGroups(result.data as CanonicalCandidate[])
  if (groups.length === 0) return {}

  // Public visitors cannot list storage folders, so read only the photo
  // metadata of the few candidate listings with the service role.
  const hashes = await readListingPhotoHashes(
    createAdminClient() as unknown as StorageListClient,
    groups.flat(),
  )
  return Object.fromEntries(resolveDuplicateCanonicals(groups, hashes))
}

// Created on first use, so modules that import this one load without Next's cache.
let readCachedCanonicals: (() => Promise<Record<string, string>>) | undefined

/**
 * Slug of a duplicate listing -> slug of the older listing it copies.
 * Empty when the lookup fails, so pages keep their own canonical.
 */
export async function getDuplicateListingCanonicals(): Promise<Record<string, string>> {
  try {
    readCachedCanonicals ??= unstable_cache(loadDuplicateCanonicals, ["listing-duplicate-canonicals-v1"], {
      revalidate: 900,
      tags: ["seo-sitemap-inventory", "public-listings"],
    })
    return await readCachedCanonicals()
  } catch (error) {
    console.warn("listing_duplicate_canonicals_unavailable", error instanceof Error ? error.message : "unknown")
    return {}
  }
}
