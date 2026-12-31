import "server-only"

import { unstable_cache } from "next/cache"
import { after } from "next/server"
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

/** Reads the photo hashes of one listing folder, for the file names it shows. Throws on failure. */
export type FolderHashReader = (sellerId: string, listingId: string, names: string[]) => Promise<string[]>

export function storageFolderReader(client: StorageListClient): FolderHashReader {
  return async (sellerId, listingId, names) => {
    const { data, error } = await client.storage
      .from(LISTING_IMAGES_BUCKET)
      .list(`${sellerId}/${listingId}`, { limit: 100 })
    if (error || !Array.isArray(data)) throw new Error("listing_photo_folder_unavailable")
    const shown = new Set(names)
    const tags = new Set<string>()
    for (const file of data) {
      // Uploads abandoned after a failed or cancelled save can stay in the folder.
      if (!file.name || !shown.has(file.name)) continue
      const tag = file.metadata?.eTag
      if (typeof tag === "string" && tag.trim()) tags.add(tag.trim())
    }
    return [...tags].sort()
  }
}

/** Photo hashes (storage eTags) per listing, for the photos each listing shows now. */
export async function readListingPhotoHashes(
  listings: Array<Pick<CanonicalCandidate, "id" | "seller_id">>,
  /** File names each listing shows now; other files in its folder are ignored. */
  currentFiles: Map<string, Set<string>>,
  readFolder: FolderHashReader,
): Promise<Map<string, Set<string>>> {
  const hashes = new Map<string, Set<string>>()
  await Promise.all(listings.map(async (listing) => {
    const shown = currentFiles.get(listing.id)
    if (!listing.seller_id || !shown || shown.size === 0) return
    let tags: string[]
    try {
      tags = await readFolder(listing.seller_id, listing.id, [...shown].sort())
    } catch {
      return
    }
    if (tags.length > 0) hashes.set(listing.id, new Set(tags))
  }))
  return hashes
}

// A stored photo never changes under its file name, so a folder's hashes for a
// given set of names stay valid; reading them again on every refresh only
// loads Supabase Storage. Failures throw and are not cached.
const PHOTO_HASH_TTL_SECONDS = 7 * 24 * 60 * 60
let readCachedFolderHashes: FolderHashReader | undefined

function cachedFolderHashes(sellerId: string, listingId: string, names: string[]) {
  readCachedFolderHashes ??= unstable_cache(
    (seller: string, listing: string, files: string[]) =>
      storageFolderReader(createAdminClient() as unknown as StorageListClient)(seller, listing, files),
    ["listing-photo-hashes-v1"],
    { revalidate: PHOTO_HASH_TTL_SECONDS },
  )
  return readCachedFolderHashes(sellerId, listingId, names)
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

type CanonicalInputs = { groups: CanonicalCandidate[][]; files: Record<string, string[]> }

/** The two database reads: duplicate candidates and the photos they show now. */
async function loadCanonicalInputs(): Promise<CanonicalInputs> {
  const result = await withQueryTimeout(
    createPublicServerClient().from("listings")
      .select("id, slug, seller_id, title, price, size_id, category_id, created_at")
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(5000),
  )
  if (result.error || !Array.isArray(result.data)) throw new Error("listing_duplicates_unavailable")

  const groups = duplicateCandidateGroups(result.data as CanonicalCandidate[])
  if (groups.length === 0) return { groups: [], files: {} }

  const currentFiles = await readCurrentPhotoFiles(groups.flat().map((listing) => listing.id))
  const files = Object.fromEntries([...currentFiles].map(([id, names]) => [id, [...names].sort()]))
  return { groups, files }
}

// Created on first use, so modules that import this one load without Next's cache.
let readCachedInputs: (() => Promise<CanonicalInputs>) | undefined

function cachedInputs() {
  // Time-based only: a tag would be expired by every listing change
  // (invalidatePublicMarketplace), and the next visitor would then wait for
  // a fresh read. A canonical that lags by up to an hour is harmless.
  readCachedInputs ??= unstable_cache(
    () => withQueryTimeout(() => loadCanonicalInputs()),
    ["listing-duplicate-inputs-v1"],
    { revalidate: 3600 },
  )
  return readCachedInputs()
}

async function computeCanonicals(): Promise<Record<string, string>> {
  const { groups, files } = await cachedInputs()
  if (groups.length === 0) return {}
  const currentFiles = new Map(Object.entries(files).map(([id, names]) => [id, new Set(names)]))

  // Read photo hashes here, outside every unstable_cache callback: Next skips
  // cache reads for an unstable_cache nested in another one, which would list
  // every Storage folder again. Public visitors cannot list storage folders,
  // so the folder reads use the service role. The deadline keeps a stalled
  // storage request from holding the sitemap or a listing page.
  const hashes = await withQueryTimeout(() => readListingPhotoHashes(groups.flat(), currentFiles, cachedFolderHashes))
  return Object.fromEntries(resolveDuplicateCanonicals(groups, hashes))
}

// Each function instance keeps the result for a few minutes, so a listing
// view does not read one cache entry per candidate folder.
const MEMO_TTL_MS = 5 * 60 * 1000
const RETRY_AFTER_FAILURE_MS = 60 * 1000
let memo: { value: Record<string, string>; expires: number } | undefined
let inflight: Promise<Record<string, string>> | undefined

function refreshCanonicals(): Promise<Record<string, string>> {
  inflight ??= computeCanonicals()
    .then((value) => {
      memo = { value, expires: Date.now() + MEMO_TTL_MS }
      return value
    })
    .catch((error: unknown) => {
      console.warn("listing_duplicate_canonicals_unavailable", error instanceof Error ? error.message : "unknown")
      const value = memo?.value ?? {}
      memo = { value, expires: Date.now() + RETRY_AFTER_FAILURE_MS }
      return value
    })
    .finally(() => {
      inflight = undefined
    })
  return inflight
}

function keepAlive(task: Promise<unknown>) {
  // On Vercel, work still running after the response needs after(); without
  // it the refresh may stop before its cache writes land.
  try {
    after(() => task)
  } catch {
    // Outside a request (tests, scripts) there is nothing to extend.
  }
}

/**
 * Slug of a duplicate listing -> slug of the older listing it copies.
 * Empty when the lookup fails, so pages keep their own canonical.
 * With `waitMs`, gives up after that long; the lookup still finishes in the
 * background and fills the caches for later requests.
 */
export async function getDuplicateListingCanonicals(options: { waitMs?: number } = {}): Promise<Record<string, string>> {
  if (memo && memo.expires > Date.now()) return memo.value

  let pending: Promise<Record<string, string>>
  try {
    pending = refreshCanonicals()
  } catch (error) {
    console.warn("listing_duplicate_canonicals_unavailable", error instanceof Error ? error.message : "unknown")
    return {}
  }
  keepAlive(pending)
  // An older result serves while the refresh runs.
  if (memo) return memo.value
  if (!options.waitMs) return pending

  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<Record<string, string>>((resolve) => {
    timer = setTimeout(() => {
      console.warn("listing_duplicate_canonicals_slow", options.waitMs)
      resolve({})
    }, options.waitMs)
  })
  try {
    return await Promise.race([pending, deadline])
  } finally {
    clearTimeout(timer)
  }
}
