export type CatalogItemOption = {
  value: string
  label: string
  genders: Array<"women" | "men" | "unisex" | "kids">
  keywords: string[]
}

export type CatalogSectionOption = {
  value: "women" | "men" | "accessories" | "kids" | "perfume"
  label: string
}

export const CATALOG_SECTION_OPTIONS: CatalogSectionOption[] = [
  { value: "women", label: "ქალებისთვის" },
  { value: "men", label: "მამაკაცებისთვის" },
  { value: "accessories", label: "აქსესუარები" },
  { value: "perfume", label: "პარფიუმერია" },
  { value: "kids", label: "ბავშვებისთვის" },
]

export const TOP_LEVEL_CATEGORY_SLUGS: ReadonlySet<string> = new Set(
  CATALOG_SECTION_OPTIONS.map((item) => item.value),
)

const CATALOG_ITEM_OPTIONS: CatalogItemOption[] = [
  { value: "tshirts", label: "მაისურები", genders: ["women", "men", "unisex", "kids"], keywords: ["მაისური", "tee", "t-shirt"] },
  { value: "tops", label: "ტოპები", genders: ["women"], keywords: ["ტოპი", "crop top", "body"] },
  { value: "blouses", label: "ბლუზები", genders: ["women"], keywords: ["ბლუზა"] },
  { value: "shirts", label: "პერანგები", genders: ["women", "men", "kids"], keywords: ["პერანგი", "shirt"] },
  { value: "polos", label: "პოლოები", genders: ["men", "kids"], keywords: ["პოლო", "polo"] },
  { value: "dresses", label: "კაბები", genders: ["women", "kids"], keywords: ["კაბა", "dress"] },
  { value: "skirts", label: "ქვედაბოლოები", genders: ["women", "kids"], keywords: ["ქვედაბოლო", "skirt"] },
  { value: "sweaters", label: "სვიტერები", genders: ["women", "men", "unisex", "kids"], keywords: ["სვიტერი", "knit", "knitwear"] },
  { value: "hoodies", label: "ჰუდები", genders: ["women", "men", "unisex", "kids"], keywords: ["ჰუდი", "hoodie"] },
  { value: "blazers", label: "ჟაკეტები და პიჯაკები", genders: ["women", "men"], keywords: ["ჟაკეტი", "პიჯაკი", "blazer"] },
  { value: "jackets", label: "ქურთუკები", genders: ["women", "men", "unisex", "kids"], keywords: ["ქურთუკი", "jacket"] },
  { value: "coats", label: "პალტოები", genders: ["women", "men", "kids"], keywords: ["პალტო", "coat", "ტრენჩი"] },
  { value: "jeans", label: "ჯინსები", genders: ["women", "men", "unisex", "kids"], keywords: ["ჯინსი", "jeans", "დენიმი"] },
  { value: "trousers", label: "შარვლები", genders: ["women", "men", "unisex", "kids"], keywords: ["შარვალი", "pants", "trousers"] },
  { value: "leggings", label: "ლეგინსები", genders: ["women", "kids"], keywords: ["ლეგინსი", "leggings"] },
  { value: "shorts", label: "შორტები", genders: ["women", "men", "unisex", "kids"], keywords: ["შორტი", "shorts"] },
  { value: "sportswear", label: "სპორტული ტანსაცმელი", genders: ["women", "men", "unisex", "kids"], keywords: ["სპორტული", "ტრენინგი", "სპორტული ტანსაცმელი"] },
  { value: "suits", label: "კოსტიუმები", genders: ["men", "women"], keywords: ["კოსტიუმი", "suit"] },
  { value: "underwear", label: "საცვლები და პიჟამო", genders: ["women", "men", "kids"], keywords: ["საცვალი", "თეთრეული", "პიჟამო", "lingerie"] },
  { value: "swimwear", label: "საცურაო ტანსაცმელი", genders: ["women", "men", "kids"], keywords: ["საცურაო", "swimwear", "ბიკინი"] },
  { value: "footwear", label: "ფეხსაცმელი", genders: ["women", "men", "unisex", "kids"], keywords: ["ფეხსაცმელი", "კედი", "ბოტასი", "sneakers", "boots"] },
  { value: "bags", label: "ჩანთები", genders: ["women", "men", "unisex", "kids"], keywords: ["ჩანთა", "bag", "backpack"] },
  { value: "accessories", label: "აქსესუარები", genders: ["women", "men", "unisex", "kids"], keywords: ["აქსესუარი", "ქამარი", "ბეჭედი", "სათვალე", "სამკაული"] },
  { value: "vintage", label: "ვინტაჟი", genders: ["women", "men", "unisex"], keywords: ["ვინტაჟი", "vintage"] },
  { value: "newborn", label: "ახალშობილის ტანსაცმელი", genders: ["kids"], keywords: ["ახალშობილი", "baby", "ბოდე"] },
  { value: "school-uniform", label: "სასკოლო ფორმა", genders: ["kids"], keywords: ["სასკოლო ფორმა", "uniform"] },
]

export const PERFUME_ITEM_OPTIONS: CatalogItemOption[] = [
  { value: "parfum", label: "Parfum / Extrait", genders: ["women", "men", "unisex"], keywords: ["parfum", "extrait", "perfume", "სუნამო"] },
  { value: "edp", label: "Eau de Parfum (EDP)", genders: ["women", "men", "unisex"], keywords: ["eau de parfum", "edp", "perfume", "სუნამო"] },
  { value: "edt", label: "Eau de Toilette (EDT)", genders: ["women", "men", "unisex"], keywords: ["eau de toilette", "edt", "perfume", "სუნამო"] },
  { value: "edc", label: "Eau de Cologne (EDC)", genders: ["women", "men", "unisex"], keywords: ["eau de cologne", "edc", "cologne", "სუნამო"] },
  { value: "body-mist", label: "Body Mist", genders: ["women", "men", "unisex"], keywords: ["body mist", "mist", "სუნამო"] },
]

// Cosmetics are part of perfumery (category "perfume"). Their type is stored in
// listings.material, the column perfume uses for concentration; validated server-side.
export const COSMETICS_ITEM_OPTIONS: CatalogItemOption[] = [
  { value: "lipstick", label: "ტუჩსაცხი", genders: ["women", "men", "unisex"], keywords: ["ტუჩსაცხი", "lipstick", "lip gloss"] },
  { value: "mascara", label: "ტუში", genders: ["women", "men", "unisex"], keywords: ["ტუში", "mascara"] },
  { value: "foundation", label: "ტონალური კრემი", genders: ["women", "men", "unisex"], keywords: ["ტონალური", "foundation"] },
  // Anything outside the types above; shown only on /catalog/cosmetics (no own landing page).
  { value: "other", label: "სხვა", genders: ["women", "men", "unisex"], keywords: ["კოსმეტიკა", "cosmetics"] },
]

export const COSMETICS_TYPE_VALUES: ReadonlySet<string> = new Set(COSMETICS_ITEM_OPTIONS.map((item) => item.value))
export const PERFUME_TYPE_VALUES: ReadonlySet<string> = new Set(PERFUME_ITEM_OPTIONS.map((item) => item.value))

/** item_type value for "all cosmetics" inside perfumery. */
export const COSMETICS_GROUP = "cosmetics"

export function isCosmeticsItemType(value?: string | null) {
  return value === COSMETICS_GROUP || COSMETICS_TYPE_VALUES.has(String(value ?? ""))
}

/** Categories whose sub-type lives in listings.material and is filtered by exact match. */
export const MATERIAL_TYPED_CATEGORIES: ReadonlySet<string> = new Set(["perfume"])

const ALL_ITEM_OPTIONS = [...CATALOG_ITEM_OPTIONS, ...PERFUME_ITEM_OPTIONS, ...COSMETICS_ITEM_OPTIONS]

export function getCatalogItemOptions(gender?: string) {
  const normalized = gender === "women" || gender === "men" || gender === "unisex" || gender === "kids" ? gender : ""
  if (!normalized) return CATALOG_ITEM_OPTIONS
  return CATALOG_ITEM_OPTIONS.filter((item) => item.genders.includes(normalized))
}

export function getCatalogItemOptionsForSection(section?: string) {
  if (section === "women" || section === "men" || section === "kids") {
    return getCatalogItemOptions(section)
  }
  if (section === "accessories") {
    return CATALOG_ITEM_OPTIONS.filter((item) => item.value === "accessories")
  }
  if (section === "perfume") {
    return PERFUME_ITEM_OPTIONS
  }
  return CATALOG_ITEM_OPTIONS
}

export function getCatalogSectionLabel(value?: string | null) {
  if (!value) return ""
  return CATALOG_SECTION_OPTIONS.find((item) => item.value === value)?.label ?? getCatalogItemLabel(value)
}

export function getCatalogItemLabel(value?: string | null) {
  if (!value) return ""
  if (value === COSMETICS_GROUP) return "კოსმეტიკა"
  return ALL_ITEM_OPTIONS.find((item) => item.value === value)?.label ?? value
}

export function getCatalogItemKeywords(value?: string | null) {
  if (!value) return []
  return ALL_ITEM_OPTIONS.find((item) => item.value === value)?.keywords ?? [value]
}
