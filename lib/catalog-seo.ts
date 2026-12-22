import type { Metadata } from "next"
import { resolveCatalogState, summarizeFilters, type CatalogSearchParams } from "@/lib/catalog-page"
import { absoluteUrl, buildCatalogCanonicalPath, buildCatalogDescription, buildCatalogTitle, getCategorySeo, getLandingSeo } from "@/lib/seo"
import { DEFAULT_SHARE_IMAGE } from "@/lib/share-image"
import { getCatalogLanding, getCatalogSubcategory, type CatalogLanding } from "@/lib/catalog-urls"

export type CatalogPageParams = CatalogSearchParams & {
  saved_search_status?: string | string[]
  [key: string]: string | string[] | undefined
}

/** Set by the route (never read from the URL): which new landing page renders. */
export const LANDING_PARAM = "__landing"

export type LandingSeoContext = {
  /** Active listings on the landing; undefined = unknown → treated as not indexable. */
  inventory?: number
  minInventory: number
}

export function landingFromParams(params: CatalogPageParams): CatalogLanding | null {
  const key = typeof params[LANDING_PARAM] === "string" ? params[LANDING_PARAM] : ""
  return getCatalogLanding(key)
}

function resolveLandingSeo(params: CatalogPageParams, landing: CatalogLanding, context?: LandingSeoContext) {
  const { filters, page } = resolveCatalogState(params)
  const subcategory = landing.subcategory ? getCatalogSubcategory(landing.parent, landing.subcategory.slug) : null
  // The landing's own keys come from the route; anything else from the URL is a filter variant.
  const ownKeys = new Set<string>([LANDING_PARAM, "category", "page", ...(subcategory ? [subcategory.filterKey] : [])])
  const hasOtherFilters = Object.keys(params).some((key) => !ownKeys.has(key))
  const rawPage = typeof params.page === "string" ? params.page : ""
  const hasInvalidPage = params.page !== undefined && (page <= 1 || rawPage !== String(page))
  const enoughInventory = context?.inventory !== undefined && context.inventory >= context.minInventory
  const indexable = enoughInventory && !hasOtherFilters && params.sort === undefined && !hasInvalidPage && !Array.isArray(params.page)
  const seoEntry = getLandingSeo(landing.key)!
  const title = `${seoEntry.title}${page > 1 ? ` — გვერდი ${page}` : ""}`
  return {
    // The clean landing path is canonical for every variant (filters, sort, thin inventory).
    canonicalPath: indexable && page > 1 ? `${landing.path}?page=${page}` : landing.path,
    indexable,
    categoryLabel: landing.label,
    title,
    description: seoEntry.description || buildCatalogDescription(summarizeFilters(filters)),
    categorySeo: null as ReturnType<typeof getCategorySeo>,
    headerSeo: { h1: seoEntry.h1, intro: seoEntry.intro },
    landing,
  }
}

export function resolveCatalogSeo(params: CatalogPageParams = {}, landingContext?: LandingSeoContext) {
  const landing = landingFromParams(params)
  if (landing) return resolveLandingSeo(params, landing, landingContext)
  return resolveExistingCatalogSeo(params)
}

function resolveExistingCatalogSeo(params: CatalogPageParams) {
  const { filters, page } = resolveCatalogState(params)
  const legacyCategory = !filters.category && ["women", "men", "kids"].includes(filters.gender)
    ? filters.gender : ""
  const category = filters.category || legacyCategory
  const categoryKey = legacyCategory ? "gender" : "category"
  // Unknown, empty and repeated parameters are also non-canonical variants.
  const hasOtherFilters = Object.keys(params).some((key) => key !== categoryKey && key !== "page")
  const rawPage = typeof params.page === "string" ? params.page : ""
  const hasInvalidPage = params.page !== undefined && (page <= 1 || rawPage !== String(page))
  const seo = buildCatalogCanonicalPath({
    page, category, hasOtherFilters,
    hasSortParameter: params.sort !== undefined,
    hasTransientState: Boolean(legacyCategory) || hasInvalidPage || Array.isArray(params[categoryKey]),
  })
  const categorySeo = getCategorySeo(category)
  const title = categorySeo
    ? `${categorySeo.title}${page > 1 ? ` — გვერდი ${page}` : ""}`
    : buildCatalogTitle(page, seo.categoryLabel)
  const description = categorySeo?.description ?? buildCatalogDescription(summarizeFilters(filters))
  return {
    ...seo, title, description, categorySeo,
    headerSeo: categorySeo ? { h1: categorySeo.h1, intro: categorySeo.intro } : null,
    landing: null as CatalogLanding | null,
  }
}

export function buildCatalogMetadata(params: CatalogPageParams = {}, landingContext?: LandingSeoContext): Metadata {
  const seo = resolveCatalogSeo(params, landingContext)
  const url = absoluteUrl(seo.canonicalPath)
  return {
    title: seo.title,
    description: seo.description,
    alternates: { canonical: url },
    robots: { index: seo.indexable, follow: true },
    openGraph: { title: seo.title, description: seo.description, url, type: "website", images: [DEFAULT_SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title: seo.title, description: seo.description, images: [DEFAULT_SHARE_IMAGE] },
  }
}
