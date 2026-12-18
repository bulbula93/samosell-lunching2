import { CLOTHING_SIZE_ORDER, compareSizeLabels, sizeGroupMatchesType, type ListingSizeType, type SizeLookupOption } from "@/lib/marketplace-options"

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

export function sizePreferenceOptions(sizes: SizeLookupOption[], saved: string[] = []) {
  // A previously saved size can be absent from the current list. Keep it visible and removable.
  const options = [...sizes]
  for (const value of saved) {
    const item = split(value)
    if (item) options.push({ group_name: item.type, label: item.label })
  }
  return SIZE_PREFERENCE_GROUPS.map((group) => ({
    ...group,
    options: Array.from(new Set(options
      .filter((size) => sizeGroupMatchesType(size.group_name, group.type))
      .map((size) => String(size.label ?? "").trim())))
      .filter((label) => VALUE_PATTERN.test(`${group.type}:${label}`))
      .sort(compareSizeLabels)
      .map((label) => ({ value: `${group.type}:${label}`, label })),
  })).filter((group) => group.options.length > 0)
}

export function sizePreferenceLabels(preferences: string[]) {
  return Array.from(new Set(preferences.flatMap((value) => split(value)?.label ?? [])))
}

export function sizePreferenceShortcuts(preferences: string[]) {
  return sizePreferenceOptions([], preferences).flatMap((group) =>
    group.options.map(({ value, label }) => ({
      value,
      label: group.type === "shoes" ? `${label} (ზრდასრული)`
        : group.type === "kids_shoes" || group.type === "kids" ? `${label} (ბავშვი)`
        : label,
      href: sizePreferenceHref(value),
    })),
  )
}

function listingSizeType(listing: ListingSizeFacts): PreferenceType | null {
  const label = String(listing.size_label ?? "").trim()
  const kids = listing.gender === "kids" || listing.category_slug === "kids"
  if (/^W\d{2}$/.test(label)) return "bottoms"
  if (CLOTHING_SIZE_ORDER.includes(label)) return kids ? "kids" : "clothing"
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
  if (item.type === "shoes") search.set("gender", "adult")
  if (item.type === "kids" || item.type === "kids_shoes") search.set("gender", "kids")
  return `/catalog?${search}`
}
