import type { CatalogListing } from "@/types/marketplace"

/** Cards rendered per homepage product section (HomeProductsSection). */
export const HOME_SECTION_CARD_LIMIT = 10
/** Desktop rails have five columns: a sparser vintage row looks broken, so the section waits for a full one. */
export const HOME_VINTAGE_MIN_CARDS = 5
/** "Latest" is a 2/3/4-column grid: 12 fills whole rows at every width, 10 left two empty cells on desktop. */
export const HOME_LATEST_CARD_LIMIT = 12

type Card = Pick<CatalogListing, "id" | "seller_id" | "seller_username">

function sellerKey(item: Card) {
  // The public homepage query includes usernames but not private account IDs.
  const username = item.seller_username?.trim().toLowerCase()
  if (item.seller_id) return "seller:" + item.seller_id
  return username ? "name:" + username : "listing:" + item.id
}

/** Input is ranked by the section's own criteria. Never mutate the shared pool. */
export function diverseCards<T extends Card>(pool: readonly T[], limit = HOME_SECTION_CARD_LIMIT) {
  const seen = new Set<string>()
  const candidates = []
  for (const item of pool) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    candidates.push({ item, key: sellerKey(item) })
  }

  const result: T[] = []
  const counts = new Map<string, number>()
  let previous: string | undefined
  while (result.length < limit && candidates.length) {
    // Start with five distinct sellers on mobile, then allow two per section.
    // Relax only when necessary, retaining rank within each preference.
    let index = result.length < 5 ? candidates.findIndex(({ key }) => !counts.has(key)) : -1
    if (index < 0) index = candidates.findIndex(({ key }) => key !== previous && (counts.get(key) ?? 0) < 2)
    if (index < 0) index = candidates.findIndex(({ key }) => (counts.get(key) ?? 0) < 2)
    if (index < 0) index = candidates.findIndex(({ key }) => key !== previous)
    const [{ item, key }] = candidates.splice(Math.max(0, index), 1)
    counts.set(key, (counts.get(key) ?? 0) + 1)
    previous = key
    result.push(item)
  }
  return result
}

/** Keep all possible VIPs for expiry checks, plus a full organic selection. */
export function latestCandidates(pool: readonly CatalogListing[], vipItems: readonly CatalogListing[]) {
  const keep = new Set(vipItems.map(item => item.id))
  const organic = diverseCards(pool.filter(item => !keep.has(item.id)), HOME_LATEST_CARD_LIMIT)
  for (const item of organic) keep.add(item.id)
  return pool.filter(item => keep.has(item.id))
}

export function latestWithoutVisibleVip(
  pool: readonly CatalogListing[],
  vipItems: readonly CatalogListing[],
  limit = HOME_LATEST_CARD_LIMIT,
) {
  const shownVipIds = new Set(vipItems.slice(0, HOME_SECTION_CARD_LIMIT).map((item) => item.id))
  return diverseCards(pool.filter(item => !shownVipIds.has(item.id)), limit)
}
