// Duplicate listings: the same seller posting the same item twice.
//
// Two separate questions use this module, with different strictness:
// - While a seller creates a listing, a match on the item's own fields
//   (title, price, size, category) is enough to *warn* them; they can still
//   publish, because a store may sell several identical units.
// - For search engines, a newer listing is pointed at the older one only when
//   the fields match *and* the two share a byte-identical photo. Field matches
//   alone are common for different items ("ზედა", 15 ₾), and pointing a real
//   item's page elsewhere would hide it from Google.

export const DUPLICATE_CHECK_STATUSES = ["active", "draft", "reserved"] as const

export type DuplicateKeyFields = {
  seller_id: string | null
  title: string | null
  price: number | string | null
  size_id: string | null
  category_id: number | string | null
}

export function normalizeListingTitle(title: string | null | undefined) {
  return String(title ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function normalizePrice(price: number | string | null | undefined) {
  if (price === null || price === undefined || String(price).trim() === "") return ""
  const value = Number(price)
  return Number.isFinite(value) ? value.toFixed(2) : ""
}

/** Null when the row lacks what is needed to compare it safely. */
export function listingDuplicateKey(row: DuplicateKeyFields): string | null {
  const title = normalizeListingTitle(row.title)
  const price = normalizePrice(row.price)
  if (!row.seller_id || !title || !price || row.category_id === null || row.category_id === undefined) return null
  return [row.seller_id, String(row.category_id), price, row.size_id ?? "-", title].join("|")
}

export type OwnDuplicate = { id: string; slug: string; title: string; status: string }

type DuplicateQueryClient = {
  from: (table: "listings") => unknown
}

type DuplicateQueryBuilder = {
  select: (columns: string) => DuplicateQueryBuilder
  eq: (column: string, value: unknown) => DuplicateQueryBuilder
  is: (column: string, value: null) => DuplicateQueryBuilder
  in: (column: string, values: readonly string[]) => DuplicateQueryBuilder
  neq: (column: string, value: unknown) => DuplicateQueryBuilder
  order: (column: string, options: { ascending: boolean }) => DuplicateQueryBuilder
  limit: (count: number) => PromiseLike<{ data: unknown; error: unknown }>
}

/**
 * The seller's own active, draft or reserved listing that looks like the one
 * being created. Fails open (returns null) so a lookup problem never blocks
 * publishing.
 */
export async function findOwnDuplicateListing(
  supabase: DuplicateQueryClient,
  input: {
    sellerId: string
    excludeListingId: string
    title: string
    price: number | string
    sizeId: string | null
    categoryId: number
  },
): Promise<OwnDuplicate | null> {
  const wanted = listingDuplicateKey({
    seller_id: input.sellerId,
    title: input.title,
    price: input.price,
    size_id: input.sizeId || null,
    category_id: input.categoryId,
  })
  if (!wanted) return null

  try {
    let query = (supabase.from("listings") as DuplicateQueryBuilder)
      .select("id, slug, title, price, size_id, category_id, status, created_at")
      .eq("seller_id", input.sellerId)
      .eq("category_id", input.categoryId)
      .in("status", DUPLICATE_CHECK_STATUSES)
      .neq("id", input.excludeListingId)
    query = input.sizeId ? query.eq("size_id", input.sizeId) : query.is("size_id", null)
    const { data, error } = await query.order("created_at", { ascending: true }).limit(100)
    if (error || !Array.isArray(data)) return null

    for (const row of data as Array<DuplicateKeyFields & { id: string; slug: string; status: string }>) {
      if (listingDuplicateKey({ ...row, seller_id: input.sellerId }) === wanted) {
        return { id: row.id, slug: row.slug, title: String(row.title ?? ""), status: row.status }
      }
    }
    return null
  } catch {
    return null
  }
}

export type CanonicalCandidate = DuplicateKeyFields & {
  id: string
  slug: string
  created_at: string | null
}

/**
 * Groups listings that match on their own fields. Only groups with two or
 * more listings are returned, so callers check photos for few listings.
 */
export function duplicateCandidateGroups<T extends CanonicalCandidate>(rows: T[]): T[][] {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = listingDuplicateKey(row)
    if (!key) continue
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  return Array.from(groups.values())
    .filter((group) => group.length > 1)
    .map((group) => [...group].sort(compareByAge))
}

function compareByAge(a: CanonicalCandidate, b: CanonicalCandidate) {
  const left = a.created_at ? Date.parse(a.created_at) : Number.POSITIVE_INFINITY
  const right = b.created_at ? Date.parse(b.created_at) : Number.POSITIVE_INFINITY
  if (left !== right) return left - right
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * Maps each duplicate's slug to the slug of the oldest listing in its group
 * that shares at least one identical photo with it. `photoHashes` holds the
 * photo hashes per listing id; a listing missing from it is never treated as
 * a duplicate.
 */
export function resolveDuplicateCanonicals(
  groups: CanonicalCandidate[][],
  photoHashes: Map<string, Set<string>>,
): Map<string, string> {
  const canonicalBySlug = new Map<string, string>()
  for (const group of groups) {
    for (let index = 1; index < group.length; index += 1) {
      const listing = group[index]
      const hashes = photoHashes.get(listing.id)
      if (!hashes || hashes.size === 0) continue
      for (let older = 0; older < index; older += 1) {
        const candidate = group[older]
        // An older listing that is itself a duplicate points further back.
        if (canonicalBySlug.has(candidate.slug)) continue
        const olderHashes = photoHashes.get(candidate.id)
        if (olderHashes && [...hashes].some((hash) => olderHashes.has(hash))) {
          canonicalBySlug.set(listing.slug, candidate.slug)
          break
        }
      }
    }
  }
  return canonicalBySlug
}
