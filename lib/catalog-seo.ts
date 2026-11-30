import type { Metadata } from "next"
import { resolveCatalogState, summarizeFilters, type CatalogSearchParams } from "@/lib/catalog-page"
import { absoluteUrl, buildCatalogCanonicalPath, buildCatalogDescription, buildCatalogTitle, buildLanguageAlternates, getCategorySeo } from "@/lib/seo"
import type { Locale } from "@/lib/i18n/config"

export type CatalogPageParams = CatalogSearchParams & {
  saved_search_status?: string | string[]
  [key: string]: string | string[] | undefined
}

export function resolveCatalogSeo(params: CatalogPageParams = {}, locale: Locale = "ka") {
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
  const categorySeo = getCategorySeo(category, locale)
  const pageSuffix = page > 1 ? (locale === "ru" ? ` — страница ${page}` : ` — გვერდი ${page}`) : ""
  const title = categorySeo
    ? `${categorySeo.title}${pageSuffix}`
    : buildCatalogTitle(page, seo.categoryLabel, locale)
  const description = categorySeo?.description ?? buildCatalogDescription(summarizeFilters(filters), locale)
  return { ...seo, title, description, categorySeo }
}

export function buildCatalogMetadata(params: CatalogPageParams = {}, locale: Locale = "ka"): Metadata {
  const seo = resolveCatalogSeo(params, locale)
  const alternates = buildLanguageAlternates(seo.canonicalPath, locale)
  const url = alternates.canonical
  return {
    title: seo.title,
    description: seo.description,
    alternates,
    robots: { index: seo.indexable, follow: true },
    openGraph: { title: seo.title, description: seo.description, url, type: "website", locale: locale === "ru" ? "ru_GE" : "ka_GE", images: [{ url: absoluteUrl("/opengraph-image") }] },
    twitter: { card: "summary_large_image", title: seo.title, description: seo.description, images: [absoluteUrl("/opengraph-image")] },
  }
}
