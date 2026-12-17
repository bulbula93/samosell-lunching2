// Shared by server routes and client navigation. Keep this whitelist independent
// of database taxonomy: legacy item types still work as query filters.
export const INDEXABLE_CATALOG_CATEGORIES = [
  { value: "women", label: "ქალებისთვის" },
  { value: "men", label: "მამაკაცებისთვის" },
  { value: "kids", label: "ბავშვებისთვის" },
  { value: "footwear", label: "ფეხსაცმელი" },
  { value: "bags", label: "ჩანთები" },
  { value: "vintage", label: "ვინტაჟი" },
  { value: "accessories", label: "აქსესუარები" },
  { value: "perfume", label: "პარფიუმერია" },
] as const

export type CatalogCategory = (typeof INDEXABLE_CATALOG_CATEGORIES)[number]["value"]

export function isCatalogCategory(value: unknown): value is CatalogCategory {
  return INDEXABLE_CATALOG_CATEGORIES.some((item) => item.value === value)
}

/**
 * Stable sub-category URLs (/catalog/<parent>/<slug>). Each maps to exactly one
 * existing filter, so no data is stored twice: perfume audience reuses the
 * listing's "ვისთვისაა" (gender) value; cosmetics live inside perfumery and
 * reuse item_type (stored in listings.material, like perfume concentration).
 * New landings are indexable only with enough inventory (catalog-landing-server).
 */
export type CatalogSubcategory = {
  parent: CatalogCategory
  slug: string
  label: string
  filterKey: "gender" | "item_type" | "topic"
  filterValue: string
  /**
   * Inventory below which an already launched page leaves Google. Set it only for
   * pages reviewed with 8+ listings, so one sale does not flip them in and out.
   */
  keepIndexedFrom?: number
}

export const CATALOG_SUBCATEGORIES: readonly CatalogSubcategory[] = [
  { parent: "perfume", slug: "women", label: "ქალის სუნამოები", filterKey: "gender", filterValue: "women" },
  { parent: "perfume", slug: "men", label: "მამაკაცის სუნამოები", filterKey: "gender", filterValue: "men" },
  { parent: "perfume", slug: "unisex", label: "უნისექს სუნამოები", filterKey: "gender", filterValue: "unisex" },
  { parent: "perfume", slug: "cosmetics", label: "კოსმეტიკა", filterKey: "item_type", filterValue: "cosmetics" },
  { parent: "perfume", slug: "lipsticks", label: "ტუჩსაცხები", filterKey: "item_type", filterValue: "lipstick" },
  { parent: "perfume", slug: "mascara", label: "ტუში", filterKey: "item_type", filterValue: "mascara" },
  { parent: "perfume", slug: "foundation", label: "ტონალური კრემი", filterKey: "item_type", filterValue: "foundation" },
  // Topic pages match listing titles (see CATALOG_TOPICS). One topic = one page:
  // do not add near-duplicates such as "კაბა" next to "კაბები".
  { parent: "women", slug: "dresses", label: "კაბები", filterKey: "topic", filterValue: "dresses", keepIndexedFrom: 4 },
  { parent: "women", slug: "jackets", label: "ქურთუკები", filterKey: "topic", filterValue: "jackets", keepIndexedFrom: 4 },
  { parent: "women", slug: "trousers", label: "შარვლები", filterKey: "topic", filterValue: "trousers", keepIndexedFrom: 4 },
  { parent: "women", slug: "jeans", label: "ჯინსები", filterKey: "topic", filterValue: "jeans" },
  { parent: "women", slug: "zara", label: "Zara", filterKey: "topic", filterValue: "zara", keepIndexedFrom: 4 },
  { parent: "footwear", slug: "boots", label: "ჩექმები და კაზაჩოკები", filterKey: "topic", filterValue: "boots", keepIndexedFrom: 4 },
]

export type CatalogTopic = { titleTerms: readonly string[]; excludeTitleTerms?: readonly string[]; brand?: string }

/** What each topic page lists. Sellers write titles in Georgian, Latin and Russian. */
export const CATALOG_TOPICS: Record<string, CatalogTopic> = {
  dresses: { titleTerms: ["კაბა", "კაბებ", "dress", "платье"] },
  jackets: { titleTerms: ["ქურთუკ", "კურტკ", "ბომბერ", "jacket", "bomber", "куртк"] },
  trousers: { titleTerms: ["შარვალ", "შარვლ", "trouser", "pants", "брюк"], excludeTitleTerms: ["ჯინს", "jean", "джинс"] },
  jeans: { titleTerms: ["ჯინს", "jean", "джинс"], excludeTitleTerms: ["კაბა", "ქურთუკ", "куртк", "jacket"] },
  zara: { titleTerms: ["zara", "ზარა"], brand: "zara" },
  boots: { titleTerms: ["ჩექმ", "კაზაჩოკ", "ბათინკ", "boots", "сапог", "ботин"] },
}

/** A new landing page (a sub-category). */
export type CatalogLanding = { key: string; path: string; label: string; parent: string; subcategory: CatalogSubcategory | null }

/** Cosmetics pages: the "კოსმეტიკა" group and its types. */
export function isCosmeticsSubcategory(item?: CatalogSubcategory | null) {
  return Boolean(item && item.filterKey === "item_type")
}

export function getCatalogSubcategory(parent?: string | null, slug?: string | null) {
  return CATALOG_SUBCATEGORIES.find((item) => item.parent === parent && item.slug === slug) ?? null
}

export function getCatalogSubcategories(parent?: string | null) {
  return CATALOG_SUBCATEGORIES.filter((item) => item.parent === parent)
}

export function subcategoryPath(item: CatalogSubcategory) {
  return `/catalog/${item.parent}/${item.slug}`
}

export const NEW_CATALOG_LANDINGS: CatalogLanding[] = [
  ...CATALOG_SUBCATEGORIES.map((item) => ({ key: `${item.parent}/${item.slug}`, path: subcategoryPath(item), label: item.label, parent: item.parent, subcategory: item })),
]

export function getCatalogLanding(key?: string | null) {
  return NEW_CATALOG_LANDINGS.find((item) => item.key === key) ?? null
}

/** Valid catalog route? Returns the category (and sub-category) it renders. */
export function routeFromCatalogPath(pathname: string): { category: CatalogCategory; subcategory: CatalogSubcategory | null } | null {
  const match = pathname.match(/^\/catalog\/([^/]+)(?:\/([^/]+))?$/)
  if (!match || !isCatalogCategory(match[1])) return null
  if (!match[2]) return { category: match[1], subcategory: null }
  const subcategory = getCatalogSubcategory(match[1], match[2])
  return subcategory ? { category: match[1], subcategory } : null
}

// Cosmetics briefly had its own section (2026-12-07); keep those URLs working.
const LEGACY_COSMETICS_PATHS: Record<string, string> = {
  "/catalog/cosmetics": "/catalog/perfume/cosmetics",
  "/catalog/cosmetics/lipsticks": "/catalog/perfume/lipsticks",
  "/catalog/cosmetics/mascara": "/catalog/perfume/mascara",
  "/catalog/cosmetics/foundation": "/catalog/perfume/foundation",
}

export function legacyCatalogRedirect(pathname: string) {
  return LEGACY_COSMETICS_PATHS[pathname] ?? null
}

export function categoryFromCatalogPath(pathname: string): CatalogCategory | null {
  return routeFromCatalogPath(pathname)?.category ?? null
}

export function buildCatalogUrl(params: URLSearchParams = new URLSearchParams()) {
  const next = new URLSearchParams(params)
  const categories = next.getAll("category")
  const category = categories.length === 1 ? categories[0] : null
  let path = isCatalogCategory(category) ? `/catalog/${category}` : "/catalog"
  if (isCatalogCategory(category)) {
    next.delete("category")
    // Exactly one value of a sub-category's filter → its clean path.
    // A product type (cosmetics) is more specific than the audience, so it wins.
    const candidates = [...getCatalogSubcategories(category)].sort((a, b) =>
      Number(b.filterKey === "item_type") - Number(a.filterKey === "item_type"))
    const subcategory = candidates.find((item) => {
      const values = next.getAll(item.filterKey)
      return values.length === 1 && values[0] === item.filterValue
    })
    // A chosen item type replaces the topic ("jeans" picked on the dresses page).
    const usable = subcategory?.filterKey === "topic" && next.get("item_type") ? undefined : subcategory
    if (usable) {
      next.delete(usable.filterKey)
      path = subcategoryPath(usable)
    }
  }
  // A topic only exists as its own path, never as a query filter.
  next.delete("topic")
  return next.size ? `${path}?${next}` : path
}

export function catalogCategoryHref(category?: string | null) {
  const params = new URLSearchParams()
  if (category) params.set("category", category)
  return buildCatalogUrl(params)
}

// Clearing item filters keeps the shopper's current section and search.
export function catalogFilterResetHref(values: { category: string; q: string }) {
  const params = new URLSearchParams()
  if (values.category) params.set("category", values.category)
  if (values.q) params.set("q", values.q)
  return buildCatalogUrl(params)
}

// Preserve every non-category parameter, including duplicate values, tracking
// parameters and saved-search state. Returns null once a URL is normalized.
export function getCatalogRedirectPath(pathname: string, params: URLSearchParams) {
  // Sub-category paths carry their own filter; query rewrites are not applied there.
  if (pathname !== "/catalog" && !categoryFromCatalogPath(pathname)) return null
  if (routeFromCatalogPath(pathname)?.subcategory) return null
  const categories = params.getAll("category")
  if (categories.length !== 1) return null
  if (pathname === "/catalog" && !isCatalogCategory(categories[0])) return null
  const next = new URLSearchParams(params)
  if (!categories[0]) next.delete("category")
  const destination = buildCatalogUrl(next)
  const current = params.size ? `${pathname}?${params}` : pathname
  return destination === current ? null : destination
}
