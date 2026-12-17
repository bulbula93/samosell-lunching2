import { getCatalogItemLabel, getCatalogItemOptions } from "@/lib/catalog-taxonomy"

/** Fewer comparable listings than this would look like advice without being any. */
export const PRICE_HINT_MIN_SAMPLE = 5

export type PriceHintRow = { title: string; price: number | string; condition: string; brand_name: string | null }
export type PriceHintInput = { title: string; categorySlug: string; condition: string; brandName?: string | null }
export type PriceHint = { count: number; low: number; median: number; high: number; basis: string }

// These categories are one kind of item already; women/men/kids mix coats with T-shirts.
const SINGLE_TYPE_CATEGORIES = new Set(["footwear", "bags"])

const normalize = (value: unknown) => String(value ?? "").trim().toLocaleLowerCase("ka-GE")

/** Georgian nouns change their ending (ქურთუკი → ქურთუკის), so match on the stem. */
function stem(keyword: string) {
  return /[\u10d0-\u10ff]$/.test(keyword) && keyword.length >= 4 ? keyword.slice(0, -1) : keyword
}

export function detectItemType(title: string): string | null {
  const text = normalize(title)
  const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  for (const option of getCatalogItemOptions()) {
    const found = option.keywords.some((raw) => {
      const keyword = normalize(raw)
      if (/[ -]/.test(keyword)) return text.includes(stem(keyword))
      if (/^[a-z]+$/.test(keyword)) return words.some((word) => word === keyword || word === `${keyword}s` || word === `${keyword}es`)
      return words.some((word) => word.startsWith(stem(keyword)))
    })
    if (found) return option.value
  }
  return null
}

function quantile(sorted: number[], q: number) {
  const position = (sorted.length - 1) * q
  const base = Math.floor(position)
  const next = sorted[base + 1] ?? sorted[base]
  return sorted[base] + (next - sorted[base]) * (position - base)
}

function summarize(rows: PriceHintRow[], basis: string): PriceHint | null {
  const prices = rows.map((row) => Number(row.price)).filter((price) => Number.isFinite(price) && price > 0).sort((a, b) => a - b)
  if (prices.length < PRICE_HINT_MIN_SAMPLE) return null
  const round = (value: number) => (value >= 10 ? Math.round(value) : Math.round(value * 10) / 10)
  return { count: prices.length, low: round(quantile(prices, 0.25)), median: round(quantile(prices, 0.5)), high: round(quantile(prices, 0.75)), basis }
}

/** Most specific comparison with enough listings, or null. These are asking prices, never sale prices. */
export function buildPriceHint(input: PriceHintInput, rows: PriceHintRow[]): PriceHint | null {
  const type = SINGLE_TYPE_CATEGORIES.has(input.categorySlug) ? input.categorySlug : detectItemType(input.title)
  if (!type) return null
  const label = getCatalogItemLabel(type)
  const sameType = SINGLE_TYPE_CATEGORIES.has(input.categorySlug) ? rows : rows.filter((row) => detectItemType(row.title) === type)
  const brand = normalize(input.brandName)
  return (brand ? summarize(sameType.filter((row) => normalize(row.brand_name) === brand), `${label}, ${input.brandName}`) : null)
    ?? summarize(sameType.filter((row) => row.condition === input.condition), `${label}, იგივე მდგომარეობა`)
    ?? summarize(sameType, label)
}
