import { sizeGroupMatchesType, type ListingSizeType } from "@/lib/marketplace-options"

export const MAX_SIZE_PREFERENCES = 20

export const SIZE_PREFERENCE_GROUPS = [
  { type: "clothing", label: "ტანსაცმელი" },
  { type: "bottoms", label: "შარვალი / ჯინსი" },
  { type: "shoes", label: "ფეხსაცმელი" },
  { type: "kids", label: "საბავშვო ტანსაცმელი" },
  { type: "kids_shoes", label: "საბავშვო ფეხსაცმელი" },
] as const satisfies ReadonlyArray<{ type: ListingSizeType; label: string }>

type PreferenceType = (typeof SIZE_PREFERENCE_GROUPS)[number]["type"]
type ListingSizeFacts = { size_label?: string | null; gender?: string | null; category_slug?: string | null }

const VALUE_PATTERN = /^(clothing|bottoms|shoes|kids|kids_shoes):([A-Z0-9]{1,6})$/

function split(value: string) {
  const match = VALUE_PATTERN.exec(value)
  return match ? { type: match[1] as PreferenceType, label: match[2] } : null
}

/** Stored as "shoes:38", because 34 and 35 exist both as adult and as children's shoe sizes. */
export function normalizeSizePreferences(values: unknown): string[] {
  if (!Array.isArray(values)) return []
  return Array.from(new Set(values.filter((value): value is string => typeof value === "string" && VALUE_PATTERN.test(value))))
    .slice(0, MAX_SIZE_PREFERENCES)
}

// Letter sizes come from three lookup groups with their own sort orders, so order them here.
const LETTER_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL"]
function compareLabels(left: string, right: string) {
  const a = LETTER_ORDER.indexOf(left), b = LETTER_ORDER.indexOf(right)
  return a >= 0 && b >= 0 ? a - b : left.localeCompare(right, "en", { numeric: true })
}

export function sizePreferenceOptions(sizes: Array<{ label?: string | null; group_name?: string | null }>) {
  return SIZE_PREFERENCE_GROUPS.map((group) => ({
    ...group,
    options: Array.from(new Set(sizes
      .filter((size) => sizeGroupMatchesType(size.group_name, group.type))
      .map((size) => String(size.label ?? "").trim())))
      .filter((label) => VALUE_PATTERN.test(`${group.type}:${label}`))
      .sort(compareLabels)
      .map((label) => ({ value: `${group.type}:${label}`, label })),
  })).filter((group) => group.options.length > 0)
}

export function sizePreferenceLabels(preferences: string[]) {
  return Array.from(new Set(preferences.flatMap((value) => split(value)?.label ?? [])))
}

function listingSizeType(listing: ListingSizeFacts): PreferenceType | null {
  const label = String(listing.size_label ?? "").trim()
  const kids = listing.gender === "kids" || listing.category_slug === "kids"
  if (/^W\d{2}$/.test(label)) return "bottoms"
  if (/^(XXS|XS|S|M|L|XL|XXL|3XL)$/.test(label)) return "clothing"
  if (!/^\d{2,3}$/.test(label)) return null
  if (Number(label) >= 56) return "kids"
  return kids || Number(label) < 34 ? "kids_shoes" : "shoes"
}

/**
 * true: the listing is in one of the person's sizes. false: it is a kind of size they told us
 * about, but a different one. null: we cannot tell (no size, One Size, a kind they did not set).
 */
export function matchesSizePreference(listing: ListingSizeFacts, preferences: string[]): boolean | null {
  const type = listingSizeType(listing)
  if (!type) return null
  const mine = preferences.map(split).filter((item) => item?.type === type)
  if (mine.length === 0) return null
  return mine.some((item) => item?.label === String(listing.size_label).trim())
}

export function sizePreferenceHref(value: string) {
  const item = split(value)
  if (!item) return "/catalog"
  const search = new URLSearchParams({ size: item.label })
  if (item.type === "kids" || item.type === "kids_shoes") search.set("gender", "kids")
  return `/catalog?${search}`
}
