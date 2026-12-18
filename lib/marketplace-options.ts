export const GEORGIA_CITIES = [
  "თბილისი",
  "ბათუმი",
  "ქუთაისი",
  "რუსთავი",
  "გორი",
  "ზუგდიდი",
  "ფოთი",
  "თელავი",
  "ახალციხე",
  "ოზურგეთი",
  "მარნეული",
  "მცხეთა",
  "ქობულეთი",
  "ბორჯომი",
  "ხაშური",
  "სამტრედია",
  "სენაკი",
  "ზესტაფონი",
  "გარდაბანი",
  "ბოლნისი",
  "ჭიათურა",
  "წყალტუბო",
  "ამბროლაური",
  "ყვარელი",
  "ლაგოდეხი",
  "დუშეთი",
  "კასპი",
  "ახალქალაქი",
  "ნინოწმინდა",
] as const

export type ListingSizeType =
  | "clothing"
  | "bottoms"
  | "shoes"
  | "kids"
  | "kids_shoes"
  | "universal"
  | "perfume"

export type SizeLookupOption = {
  label?: string | null
  group_name?: string | null
}

export const ADULT_SIZE_TYPE_OPTIONS: Array<{ value: ListingSizeType; label: string }> = [
  { value: "clothing", label: "ტანსაცმელი" },
  { value: "bottoms", label: "შარვალი / ჯინსი" },
  { value: "shoes", label: "ფეხსაცმელი" },
  { value: "universal", label: "უნივერსალური / One Size" },
]

export const KIDS_SIZE_TYPE_OPTIONS: Array<{ value: ListingSizeType; label: string }> = [
  { value: "kids", label: "საბავშვო ტანსაცმელი" },
  { value: "kids_shoes", label: "საბავშვო ფეხსაცმელი" },
  { value: "universal", label: "უნივერსალური / One Size" },
]

export const PERFUME_SIZE_TYPE_OPTIONS: Array<{ value: ListingSizeType; label: string }> = [
  { value: "perfume", label: "მოცულობა (ml)" },
]

const BOTTOM_ITEM_TYPES = new Set(["jeans", "trousers", "leggings", "shorts", "skirts"])
const UNIVERSAL_ITEM_TYPES = new Set(["bags", "accessories"])
const KIDS_ITEM_TYPES = new Set(["newborn", "school-uniform"])

export function normalizeListingSizeType(groupName?: string | null): ListingSizeType | null {
  if (!groupName) return null
  if (groupName === "women" || groupName === "men" || groupName === "clothing") return "clothing"
  if (
    groupName === "bottoms" ||
    groupName === "shoes" ||
    groupName === "kids" ||
    groupName === "kids_shoes" ||
    groupName === "universal" ||
    groupName === "perfume"
  ) {
    return groupName
  }
  return null
}

export function recommendedListingSizeType(categorySlug?: string | null, gender?: string | null): ListingSizeType {
  const category = String(categorySlug ?? "")
  const normalizedGender = String(gender ?? "")

  if (category === "perfume") return "perfume"
  if (category === "footwear") return normalizedGender === "kids" ? "kids_shoes" : "shoes"
  if (BOTTOM_ITEM_TYPES.has(category)) return normalizedGender === "kids" ? "kids" : "bottoms"
  if (KIDS_ITEM_TYPES.has(category) || normalizedGender === "kids") return "kids"
  if (UNIVERSAL_ITEM_TYPES.has(category) || category === "accessories") return "universal"
  return "clothing"
}

export function listingSizeTypeOptions(gender?: string | null, categorySlug?: string | null) {
  if (categorySlug === "perfume") return PERFUME_SIZE_TYPE_OPTIONS
  return gender === "kids" ? KIDS_SIZE_TYPE_OPTIONS : ADULT_SIZE_TYPE_OPTIONS
}

export function sizeGroupMatchesType(groupName: string | null | undefined, sizeType: ListingSizeType) {
  const group = String(groupName ?? "")
  if (sizeType === "clothing") return group === "clothing" || group === "women" || group === "men"
  return group === sizeType
}

// Legacy men's, women's and shared sizes have overlapping database sort orders.
export const CLOTHING_SIZE_ORDER: readonly string[] = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL"]
const naturalSizeOrder = new Intl.Collator("en", { numeric: true })

export function compareSizeLabels(left: string, right: string) {
  const a = CLOTHING_SIZE_ORDER.indexOf(left)
  const b = CLOTHING_SIZE_ORDER.indexOf(right)
  if (a !== b) {
    if (a < 0) return 1
    if (b < 0) return -1
    return a - b
  }
  // Break numeric ties (e.g. 09 and 9) without rewriting stored labels.
  return naturalSizeOrder.compare(left, right) || (left < right ? -1 : left > right ? 1 : 0)
}

export function getCatalogSizeLabels(
  sizes: SizeLookupOption[],
  categorySlug?: string | null,
  gender?: string | null,
  currentSize?: string | null,
) {
  const type = recommendedListingSizeType(categorySlug, gender)
  const labels: string[] = []

  for (const size of sizes) {
    const label = String(size.label ?? "").trim()
    if (!label) continue
    if (sizeGroupMatchesType(size.group_name, type)) labels.push(label)
    if (type === "clothing" && size.group_name === "universal") labels.push(label)
  }

  const current = String(currentSize ?? "").trim()
  if (current) labels.push(current)
  return Array.from(new Set(labels)).sort(compareSizeLabels)
}

/**
 * Standard colour list — the single source for the listing forms, server-side
 * validation and the catalog colour facet. Legacy free-text values stay valid
 * on listings that already have them (see `isAllowedListingAttribute`).
 */
export const LISTING_COLORS = [
  "შავი",
  "თეთრი",
  "ნაცრისფერი",
  "ბეჟი",
  "კრემისფერი",
  "ყავისფერი",
  "წითელი",
  "ბორდო",
  "ვარდისფერი",
  "ფორთოხლისფერი",
  "ყვითელი",
  "მწვანე",
  "ზეთისხილისფერი",
  "ცისფერი",
  "ლურჯი",
  "მუქი ლურჯი",
  "იასამნისფერი",
  "ოქროსფერი",
  "ვერცხლისფერი",
  "ჭრელი",
] as const

/** Case- and whitespace-insensitive key used to detect obvious duplicates ("Navy  Blue" = "navy blue"). */
export function attributeKey(value?: string | null) {
  return String(value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("ka-GE")
}

/** Returns the standard spelling of a value from `list`, or null when it is not a standard value. */
export function standardAttributeValue(list: readonly string[], value?: string | null): string | null {
  const key = attributeKey(value)
  if (!key) return null
  return list.find((item) => attributeKey(item) === key) ?? null
}

/**
 * New values must come from the standard list. A legacy value that the listing
 * already has may be kept unchanged, so editing an old listing never forces a
 * data rewrite.
 */
export function isAllowedListingAttribute(list: readonly string[], value: string | null, legacyValue?: string | null) {
  if (!value) return true
  if (standardAttributeValue(list, value)) return true
  return Boolean(legacyValue) && attributeKey(legacyValue) === attributeKey(value)
}

export type FacetGroup = { label: string; variants: string[] }

/**
 * Merges facet values that differ only by case or extra whitespace. The label
 * is the standard spelling when one exists, otherwise the first value seen.
 * `variants` keeps every stored spelling so filtering still finds old listings.
 */
export function groupFacetValues(values: readonly string[], standard: readonly string[] = []): FacetGroup[] {
  const groups = new Map<string, FacetGroup>()
  for (const raw of values) {
    const value = String(raw ?? "").trim()
    const key = attributeKey(value)
    if (!key) continue
    const group = groups.get(key)
    if (group) {
      if (!group.variants.includes(value)) group.variants.push(value)
      continue
    }
    groups.set(key, { label: standardAttributeValue(standard, value) ?? value.replace(/\s+/g, " "), variants: [value] })
  }
  return Array.from(groups.values())
}

/** Finds the facet group for a filter value from a URL (any spelling), keeping old links working. */
export function findFacetGroup(groups: readonly FacetGroup[], value?: string | null): FacetGroup | null {
  const key = attributeKey(value)
  if (!key) return null
  return groups.find((group) => attributeKey(group.label) === key) ?? null
}

/**
 * Size types that make sense for a category. Bags and accessories only have
 * "One Size", so the size field is hidden for them instead of being forced.
 */
export function allowedListingSizeTypes(categorySlug?: string | null, gender?: string | null): ListingSizeType[] {
  const recommended = recommendedListingSizeType(categorySlug, gender)
  if (recommended === "universal" || recommended === "perfume") return [recommended]
  if (recommended === "shoes" || recommended === "kids_shoes") return [recommended, "universal"]
  return Array.from(new Set<ListingSizeType>([recommended, "universal"]))
}

export function listingNeedsSizeField(categorySlug?: string | null, gender?: string | null) {
  return recommendedListingSizeType(categorySlug, gender) !== "universal"
}

/** True when a stored size group may be used for the category/gender (server-side check). */
export function sizeGroupAllowedForListing(groupName: string | null | undefined, categorySlug?: string | null, gender?: string | null) {
  return allowedListingSizeTypes(categorySlug, gender).some((type) => sizeGroupMatchesType(groupName, type))
}
