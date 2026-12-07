import type { CatalogListing } from "@/types/marketplace"

/** Cards rendered per homepage product section (HomeProductsSection). */
export const HOME_SECTION_CARD_LIMIT = 10

/**
 * "ბოლოს დამატებული" must not repeat a listing that is already visible in the
 * VIP block. Gaps are filled with the next newest unique listings from `pool`
 * (already newest-first). VIP rules, order and placement are untouched.
 */
export function latestWithoutVisibleVip(
  pool: readonly CatalogListing[],
  vipItems: readonly CatalogListing[],
  limit = HOME_SECTION_CARD_LIMIT,
) {
  const shownVipIds = new Set(vipItems.slice(0, HOME_SECTION_CARD_LIMIT).map((item) => item.id))
  const seen = new Set<string>()
  const result: CatalogListing[] = []
  for (const item of pool) {
    if (shownVipIds.has(item.id) || seen.has(item.id)) continue
    seen.add(item.id)
    result.push(item)
    if (result.length >= limit) break
  }
  return result
}
