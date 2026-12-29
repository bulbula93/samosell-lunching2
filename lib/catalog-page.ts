import { buildCatalogUrl, CATALOG_TOPICS, getCatalogSubcategories } from "@/lib/catalog-urls"
import {
  getCatalogItemKeywords,
  getCatalogItemLabel,
  getCatalogSectionLabel,
  COSMETICS_GROUP,
  COSMETICS_ITEM_OPTIONS,
  MATERIAL_TYPED_CATEGORIES,
  TOP_LEVEL_CATEGORY_SLUGS,
} from "@/lib/catalog-taxonomy"
import { normalizeListingPublicId } from "@/lib/listings"
import { MY_SIZE, catalogSizeGroup } from "@/lib/catalog-my-size"

export type CatalogSearchParams = {
  q?: string | string[]
  category?: string | string[]
  item_type?: string | string[]
  topic?: string | string[]
  brand?: string | string[]
  size?: string | string[]
  color?: string | string[]
  city?: string | string[]
  condition?: string | string[]
  new_only?: string | string[]
  recent?: string | string[]
  gender?: string | string[]
  vip?: string | string[]
  sale_type?: string | string[]
  sort?: string | string[]
  min_price?: string | string[]
  max_price?: string | string[]
  page?: string | string[]
}

export type CatalogFilters = {
  q: string
  category: string
  item_type: string
  /** Topic page (/catalog/women/dresses). Empty unless it belongs to the category. */
  topic: string
  brand: string
  size: string
  color: string
  city: string
  condition: string
  gender: string
  vip: string
  recent: string
  sale_type: string
  min_price: string
  max_price: string
}

export type CatalogDatabaseFilters = {
  query: string
  publicId: string
  categorySlug: string
  gender: string
  /** women/men/kids section pages: match the gender OR the listing's section (category). */
  section: "" | "women" | "men" | "kids"
  itemKeywords: string[]
}

/** Fills whole rows at 2, 3 and 5 columns (CatalogResultsGrid); only the 4-column tablet/laptop width keeps two empty cells. */
export const PAGE_SIZE = 30
export const CATALOG_SORT_VALUES = [
  "relevance",
  "latest",
  "popular",
  "price_asc",
  "price_desc",
  "vip",
] as const

const readParam = (value?: string | string[]) => (typeof value === "string" ? value : "")
export const safeQueryValue = (value: string) => value.replace(/,/g, " ").trim()
export const normalizeText = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ")

export function parsePage(value: string) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1
}

export function formatCount(value: number) {
  return new Intl.NumberFormat("ka-GE").format(value)
}

type CatalogFilterable = {
  or: (filters: string) => unknown
  eq: (column: string, value: string | boolean) => unknown
  in?: (column: string, values: string[]) => unknown
  gte: (column: string, value: number | string) => unknown
  lte: (column: string, value: number) => unknown
}

function addItemKeywords(searchTerms: Set<string>, value?: string) {
  if (!value) return
  for (const keyword of getCatalogItemKeywords(value)) searchTerms.add(keyword)
}

function textSearchClauses(terms: string[]) {
  return terms.flatMap((term) => [
    `title.ilike.%${term}%`,
    `description.ilike.%${term}%`,
    `category_name.ilike.%${term}%`,
    `brand_name.ilike.%${term}%`,
  ])
}

export function getCatalogDatabaseFilters(
  filters: Record<string, string>,
): CatalogDatabaseFilters {
  const itemKeywords = new Set<string>()
  const category = filters.category
  let categorySlug = ""
  let gender = filters.gender
  let section: CatalogDatabaseFilters["section"] = ""

  if (category) {
    if (category === "women" || category === "men" || category === "kids") {
      // A listing placed in the kids section but saved with gender "unisex" (or similar)
      // must still appear on /catalog/kids — the section is matched separately below.
      section = category
      gender = ""
    } else if (category === "accessories" || category === "vintage" || category === "perfume") {
      categorySlug = category
    } else if (filters.topic) {
      // The topic's title match is narrower than the section's keywords.
    } else if (category === "footwear" || category === "bags") {
      addItemKeywords(itemKeywords, category)
    } else if (!TOP_LEVEL_CATEGORY_SLUGS.has(category)) {
      // Backward compatibility for old links where the item type lived in `category`.
      addItemKeywords(itemKeywords, category)
    }
  }

  if (!MATERIAL_TYPED_CATEGORIES.has(category)) addItemKeywords(itemKeywords, filters.item_type)

  const publicId = normalizeListingPublicId(filters.q)

  return {
    query: publicId ? "" : filters.q || "",
    publicId,
    categorySlug,
    gender,
    section,
    itemKeywords: Array.from(itemKeywords),
  }
}

/** Every stored spelling of a merged facet value (e.g. "Navy Blue" and "navy blue"). */
export type CatalogFacetVariants = {
  mySizes?: readonly string[]
  color?: readonly string[]
  city?: readonly string[]
}

function matchAttribute<T>(
  query: T & CatalogFilterable,
  column: string,
  value: string,
  variants?: readonly string[],
) {
  const values = Array.from(new Set([value, ...(variants ?? [])].filter(Boolean)))
  if (values.length > 1 && typeof query.in === "function") {
    return query.in(column, values) as T & CatalogFilterable
  }
  return query.eq(column, value) as T & CatalogFilterable
}

/**
 * PostgREST `or` clause for a women / men / kids section page.
 * A listing belongs to a section when its gender or its category is that section.
 * Women and men sections also include unisex listings, except those placed in the
 * other adult section or in kids (those categories say who the item is for).
 */
export function catalogSectionClause(section: Exclude<CatalogDatabaseFilters["section"], "">) {
  const base = `gender.eq.${section},category_slug.eq.${section}`
  if (section === "kids") return base
  const excluded = [section === "women" ? "men" : "women", "kids"].join(",")
  return `${base},and(gender.eq.unisex,or(category_slug.is.null,category_slug.not.in.(${excluded})))`
}

const ADULT_CLAUSE = "and(gender.neq.kids,or(category_slug.is.null,category_slug.neq.kids))"

// These audiences cover multiple stored values and cannot be passed as one gender to the ranked RPC.
export function usesSizeAudience(filters: Pick<CatalogDatabaseFilters, "gender">, size: string) {
  return filters.gender === "adult" || (filters.gender === "kids" && Boolean(size))
}

export function applyCatalogFilters<T>(
  query: T,
  filters: Record<string, string>,
  variants: CatalogFacetVariants = {},
) {
  let next = query as T & CatalogFilterable
  const databaseFilters = getCatalogDatabaseFilters(filters)

  if (databaseFilters.publicId) {
    next = next.eq("public_id", databaseFilters.publicId) as T & CatalogFilterable
  }

  if (databaseFilters.query) {
    next = next.or(
      Array.from(new Set(textSearchClauses([databaseFilters.query]))).join(","),
    ) as T & CatalogFilterable
  }

  if (databaseFilters.itemKeywords.length > 0) {
    next = next.or(
      Array.from(new Set(textSearchClauses(databaseFilters.itemKeywords))).join(","),
    ) as T & CatalogFilterable
  }

  const topic = filters.topic ? CATALOG_TOPICS[filters.topic] : undefined
  if (topic) {
    next = next.or([
      ...topic.titleTerms.map((term) => `title.ilike.%${term}%`),
      ...(topic.brand ? [`brand_name.ilike.${topic.brand}`] : []),
    ].join(",")) as T & CatalogFilterable
    for (const term of topic.excludeTitleTerms ?? []) {
      next = next.or(`title.not.ilike.%${term}%`) as T & CatalogFilterable
    }
  }

  if (databaseFilters.categorySlug) {
    next = next.eq("category_slug", databaseFilters.categorySlug) as T & CatalogFilterable
  }

  // Brand is exposed for perfume mode and remains backward-compatible for legacy URLs.
  if (filters.brand) next = next.eq("brand_name", filters.brand) as T & CatalogFilterable
  if (filters.category === "perfume") {
    // Perfumery holds perfumes and cosmetics; the kind lives in listings.material.
    const cosmeticsTypes = COSMETICS_ITEM_OPTIONS.map((item) => item.value)
    if (filters.item_type === COSMETICS_GROUP && typeof next.in === "function") {
      next = next.in("material", cosmeticsTypes) as T & CatalogFilterable
    } else if (filters.item_type) {
      next = next.eq("material", filters.item_type) as T & CatalogFilterable
    } else if (filters.gender) {
      // "ქალის / მამაკაცის / უნისექს სუნამოები" list perfumes only, never cosmetics.
      next = next.or(`material.is.null,material.not.in.(${cosmeticsTypes.join(",")})`) as T & CatalogFilterable
    }
  } else if (MATERIAL_TYPED_CATEGORIES.has(filters.category) && filters.item_type) {
    next = next.eq("material", filters.item_type) as T & CatalogFilterable
  }
  if (filters.size === MY_SIZE && variants.mySizes?.length && next.in) {
    next = next.in("size_label", [...variants.mySizes]) as T & CatalogFilterable
    // The same shoe number can belong to a child or an adult.
    if (catalogSizeGroup(filters) === "shoes" && databaseFilters.gender !== "adult") {
      next = next.or(ADULT_CLAUSE) as T & CatalogFilterable
    }
  } else if (filters.size) next = next.eq("size_label", filters.size) as T & CatalogFilterable
  if (filters.color) next = matchAttribute(next, "color", filters.color, variants.color)
  if (filters.city) next = matchAttribute(next, "city", filters.city, variants.city)
  if (filters.condition) next = next.eq("condition", filters.condition) as T & CatalogFilterable
  if (databaseFilters.section) {
    next = next.or(catalogSectionClause(databaseFilters.section)) as T & CatalogFilterable
  } else if (usesSizeAudience(databaseFilters, filters.size)) {
    // A unisex item in the kids section is still a children's item.
    if (databaseFilters.gender === "kids") {
      next = next.or(catalogSectionClause("kids")) as T & CatalogFilterable
    } else {
      next = next.or(ADULT_CLAUSE) as T & CatalogFilterable
    }
  } else if (databaseFilters.gender) {
    next = next.eq("gender", databaseFilters.gender) as T & CatalogFilterable
  }
  if (filters.vip === "1") next = next.eq("is_vip", true) as T & CatalogFilterable
  // Offer recent inventory as a deliberate browse opt-in. VIP/featured ranking
  // stays exactly as it was; publication age never supersedes promotion tier.
  if (filters.recent === "7" && !databaseFilters.query) {
    next = next.gte("published_at", new Date(Date.now() - 7 * 86400_000).toISOString()) as T & CatalogFilterable
  }
  if (filters.sale_type) next = next.eq("sale_type", filters.sale_type) as T & CatalogFilterable
  if (filters.min_price) {
    const minPrice = Number.parseInt(filters.min_price, 10)
    if (Number.isFinite(minPrice)) next = next.gte("price", minPrice) as T & CatalogFilterable
  }
  if (filters.max_price) {
    const maxPrice = Number.parseInt(filters.max_price, 10)
    if (Number.isFinite(maxPrice)) next = next.lte("price", maxPrice) as T & CatalogFilterable
  }

  return next as T
}

export function getCatalogPath(params: URLSearchParams, page: number) {
  const next = new URLSearchParams(params)
  if (page <= 1) next.delete("page")
  else next.set("page", String(page))
  return buildCatalogUrl(next)
}

export function summarizeFilters(filters: Record<string, string>) {
  const active = [] as string[]
  const conditionLabels: Record<string, string> = { new: "ახალი", like_new: "თითქმის ახალი", good: "კარგი", fair: "საშუალო" }
  const genderLabels: Record<string, string> = { women: "ქალები", men: "კაცები", unisex: "უნისექსი", kids: "ბავშვები", adult: "ზრდასრულები" }
  if (filters.q) active.push(`ძებნა: ${filters.q}`)
  if (filters.category) active.push(`კატეგორია: ${getCatalogSectionLabel(filters.category)}`)
  if (filters.item_type) active.push(`ნივთის ტიპი: ${getCatalogItemLabel(filters.item_type)}`)
  if (filters.brand) active.push(`ბრენდი: ${filters.brand}`)
  if (filters.size === MY_SIZE) active.push("ჩემი ზომა")
  else if (filters.size) active.push(`${filters.category === "perfume" ? "მოცულობა" : "ზომა"}: ${filters.size}`)
  if (filters.color) active.push(`ფერი: ${filters.color}`)
  if (filters.city) active.push(`ქალაქი: ${filters.city}`)
  if (filters.condition) active.push(`მდგომარეობა: ${conditionLabels[filters.condition] ?? filters.condition}`)
  if (filters.gender) active.push(`სექცია: ${genderLabels[filters.gender] ?? filters.gender}`)
  if (filters.vip === "1") active.push("მხოლოდ VIP")
  if (filters.recent === "7") active.push("ბოლო 7 დღეში დამატებული")
  if (filters.sale_type === "gift") active.push("ჩუქება")
  if (filters.min_price || filters.max_price) active.push(`ფასი: ${filters.min_price || "0"}-${filters.max_price || "∞"} ₾`)
  return active
}

function readTopic(category: string, value: string) {
  return getCatalogSubcategories(category).some((item) => item.filterKey === "topic" && item.filterValue === value) ? value : ""
}

export function resolveCatalogState(params: CatalogSearchParams = {}) {
  const filters: CatalogFilters = {
    q: safeQueryValue(readParam(params.q)),
    category: readParam(params.category),
    item_type: readParam(params.item_type),
    topic: readTopic(readParam(params.category), readParam(params.topic)),
    brand: readParam(params.brand),
    size: readParam(params.size),
    color: readParam(params.color),
    city: readParam(params.city),
    condition: readParam(params.condition) || (readParam(params.new_only) ? "new" : ""),
    gender: readParam(params.gender),
    vip: readParam(params.vip),
    // Relevance searches have their own ranking; recent is browse-only.
    recent: readParam(params.q) ? "" : (readParam(params.recent) === "7" ? "7" : ""),
    sale_type: readParam(params.sale_type),
    min_price: readParam(params.min_price),
    max_price: readParam(params.max_price),
  }
  const defaultSort = filters.q ? "relevance" : "latest"
  const requestedSort = readParam(params.sort)
  const sort =
    (CATALOG_SORT_VALUES as readonly string[]).includes(requestedSort) &&
    (requestedSort !== "relevance" || Boolean(filters.q))
      ? requestedSort
      : defaultSort
  const page = parsePage(readParam(params.page))

  const queryParams = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value) queryParams.set(key, value)
  })
  if (sort && sort !== defaultSort) queryParams.set("sort", sort)
  if (page > 1) queryParams.set("page", String(page))

  return {
    filters,
    sort,
    page,
    queryParams,
    currentPath: getCatalogPath(queryParams, page),
  }
}
