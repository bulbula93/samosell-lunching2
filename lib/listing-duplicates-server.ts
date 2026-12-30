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
  /** File names each listing shows now; other files in its folder are ignored. */
  currentFiles: Map<string, Set<string>>,
): Promise<Map<string, Set<string>>> {
  const hashes = new Map<string, Set<string>>()
  await Promise.all(listings.map(async (listing) => {
    const shown = currentFiles.get(listing.id)
    if (!listing.seller_id || !shown || shown.size === 0) return
    const { data, error } = await client.storage
      .from(LISTING_IMAGES_BUCKET)
      .list(`${listing.seller_id}/${listing.id}`, { limit: 100 })
    if (error || !Array.isArray(data)) return
    const tags = new Set<string>()
    for (const file of data) {
      // Uploads abandoned after a failed or cancelled save can stay in the folder.
      if (!file.name || !shown.has(file.name)) continue
      const tag = file.metadata?.eTag
      if (typeof tag === "string" && tag.trim()) tags.add(tag.trim())
    }
    if (tags.size > 0) hashes.set(listing.id, tags)
  }))
  return hashes
}

/** Storage file names of the photos each listing currently shows. */
export function currentPhotoFileNames(rows: Array<{ listing_id: string | null; image_url: string | null }>) {
  const marker = `/storage/v1/object/public/${LISTING_IMAGES_BUCKET}/`
  const files = new Map<string, Set<string>>()
  for (const row of rows) {
    if (!row.listing_id || !row.image_url) continue
    const index = row.image_url.indexOf(marker)
    if (index === -1) continue
    const path = row.image_url.slice(index + marker.length).split(/[?#]/)[0]
    const parts = path.split("/")
    // Listing photos live at <seller>/<listing>/<file>.
    if (parts.length !== 3 || parts[1] !== row.listing_id || !parts[2]) continue
    let name: string
    try { name = decodeURIComponent(parts[2]) } catch { continue }
    const set = files.get(row.listing_id)
    if (set) set.add(name)
    else files.set(row.listing_id, new Set([name]))
  }
  return files
}

async function readCurrentPhotoFiles(listingIds: string[]) {
  const result = await withQueryTimeout(
    createPublicServerClient().from("listing_images")
      .select("listing_id, image_url")
      .in("listing_id", listingIds)
      .limit(5000),
  )
  if (result.error || !Array.isArray(result.data)) throw new Error("listing_duplicate_photos_unavailable")
  return currentPhotoFileNames(result.data as Array<{ listing_id: string | null; image_url: string | null }>)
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

  const candidates = groups.flat()
  const currentFiles = await readCurrentPhotoFiles(candidates.map((listing) => listing.id))

  // Public visitors cannot list storage folders, so read only the photo
  // metadata of the few candidate listings with the service role. The deadline
  // keeps a stalled storage request from holding the sitemap or a listing page.
  const hashes = await withQueryTimeout(() => readListingPhotoHashes(
    createAdminClient() as unknown as StorageListClient,
    candidates,
    currentFiles,
  ))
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
