import { landingFromParams, resolveCatalogSeo, type CatalogPageParams } from "@/lib/catalog-seo"
import { getLandingSeoContext } from "@/lib/catalog-landing-server"
import CatalogSubcategoryNav from "@/components/listings/CatalogSubcategoryNav"
import { serverAllowsAnalytics } from "@/lib/browser-consent-server"
import { isReadOnlyPreview } from "@/lib/preview-read-only"
import { randomUUID } from "node:crypto"
import { getCachedCatalogFilterOptions } from "@/lib/catalog-filter-options"
import { MY_SIZE, catalogSavedSizes, catalogSizeGroup } from "@/lib/catalog-my-size"
import { after } from "next/server"
import AdSlotRow from "@/components/ads/AdSlotRow"
import SiteHeader from "@/components/layout/SiteHeader"
import Link from "next/link"
import { buildCatalogUrl } from "@/lib/catalog-urls"
import CatalogLandingFilters from "@/components/listings/CatalogLandingFilters"
import PerfumeBrandCarousel from "@/components/listings/PerfumeBrandCarousel"
import CatalogPagination from "@/components/listings/CatalogPagination"
import CategorySeoContent from "@/components/listings/CategorySeoContent"
import CatalogPageHeader from "@/components/listings/CatalogPageHeader"
import CatalogResultsGrid, { MID_SLOT_CLASS } from "@/components/listings/CatalogResultsGrid"
import {
  PAGE_SIZE,
  applyCatalogFilters,
  getCatalogDatabaseFilters,
  getCatalogPath,
  resolveCatalogState,
  usesSizeAudience,
} from "@/lib/catalog-page"
import { CATALOG_SECTION_OPTIONS } from "@/lib/catalog-taxonomy"
import { GEORGIA_CITIES, LISTING_COLORS, findFacetGroup, groupFacetValues } from "@/lib/marketplace-options"
import {
  buildCatalogStructuredData,
  serializeJsonLd,
} from "@/lib/seo"
import { createClient } from "@/lib/supabase/server"
import { withQueryTimeoutResult as withQueryTimeout } from "@/lib/supabase/query-timeout"
import { compactReadOnlyRpcArgs } from "@/lib/search/read-only-rpc-args"
import type { CatalogListing } from "@/types/marketplace"


type RankedSearchPayload = {
  items?: CatalogListing[]
  total_count?: number
  ranking_version?: string | null
  rescue_mode?: string | null
  resolved_query?: string | null
}

type SearchExperimentAssignment = {
  experiment_id?: string | null
  variant?: string | null
  ranking_version?: string | null
}

const CATALOG_LISTING_SELECT =
  "id, public_id, slug, title, price, currency, condition, sale_type, city, is_vip, is_promoted, is_featured, brand_name, size_label, category_name, seller_username, seller_full_name, seller_is_verified, seller_type, seller_avatar_url, seller_store_logo_url, cover_image_url, status"


function optionalNumber(value: string) {
  if (!value) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function rescueLabel(mode: string, resolvedQuery: string, originalQuery: string) {
  if (mode === "transliteration" && resolvedQuery) {
    return `ლათინური ჩანაწერი ამოვიცანით როგორც „${resolvedQuery}“ და შესაბამის შედეგებს გაჩვენებთ.`
  }
  if (mode === "alias" && resolvedQuery) {
    return `ზუსტი შედეგი ვერ მოიძებნა. მსგავსი მნიშვნელობით „${resolvedQuery}“ შედეგებს გაჩვენებთ.`
  }
  if (mode === "fuzzy") {
    return `„${originalQuery}“-ზე ზუსტი შედეგი ვერ მოიძებნა, ამიტომ ახლო ტექსტურ დამთხვევებს გაჩვენებთ.`
  }
  return ""
}

export default async function CatalogView({ params = {} }: { params?: CatalogPageParams }) {
  const { filters, sort, page, queryParams, currentPath } = resolveCatalogState(params)
  const { q, category, item_type, topic, brand, size, color, city, condition, gender, vip, sale_type, min_price, max_price, recent } = filters
  const filterValuesFromUrl = { q, category, item_type, topic, brand, size, color, city, condition, gender, vip, sale_type, sort, min_price, max_price, recent }
  const databaseFilters = getCatalogDatabaseFilters(filters)
  const mySizeActive = size === MY_SIZE
  const useRankedSearch = Boolean(databaseFilters.query && sort === "relevance" && !sale_type && !topic && !mySizeActive && !usesSizeAudience(databaseFilters, size))
  const analyticsAllowed = await serverAllowsAnalytics()
  const searchId = q && analyticsAllowed && !isReadOnlyPreview() ? randomUUID() : null

  const rangeFrom = (page - 1) * PAGE_SIZE
  const rangeTo = rangeFrom + PAGE_SIZE - 1

  const supabase = await createClient()
  const [authResponse, filterOptions] = await Promise.all([
    supabase.auth.getUser(),
    getCachedCatalogFilterOptions().catch((error) => {
      console.warn("catalog_optional_facets_unavailable", error instanceof Error ? error.message : "unknown")
      return { sizes: [], colors: [], cities: [], brands: [] }
    }),
  ])
  const user = authResponse.data.user
  const group = catalogSizeGroup(filters)
  const savedSizes = user && group
    ? withQueryTimeout(supabase.from("user_size_preferences").select("sizes").eq("user_id", user.id), 3000)
        .then(({ data }) => catalogSavedSizes(group, data?.[0]?.sizes))
        .catch(() => [])
    : Promise.resolve([])
  // Ordinary browsing can load the shortcut and results in parallel.
  const selectedSizes = mySizeActive ? await savedSizes : undefined
  const missingSizes = mySizeActive && !selectedSizes?.length

  // Colours/cities that differ only by case or spacing are one filter option.
  // Old URLs with any spelling still select the merged option and match every
  // stored spelling, so older listings stay findable.
  const colorGroups = groupFacetValues(filterOptions.colors, LISTING_COLORS)
  const cityGroups = groupFacetValues([...GEORGIA_CITIES, ...filterOptions.cities], GEORGIA_CITIES)
  const selectedColorGroup = findFacetGroup(colorGroups, color)
  const selectedCityGroup = findFacetGroup(cityGroups, city)
  const filterValues = {
    ...filterValuesFromUrl,
    color: selectedColorGroup?.label ?? color,
    city: selectedCityGroup?.label ?? city,
  }

  let rankingVersion: string | null = null
  let experimentId: string | null = null
  let experimentVariant: string | null = null

  if (useRankedSearch && searchId) {
    const { data: assignmentData, error: assignmentError } = await withQueryTimeout(supabase.rpc(
      "get_search_experiment_assignment",
      { p_search_id: searchId },
    ))

    if (assignmentError) {
      console.error("[search-experiment] assignment failed", assignmentError.message)
    } else {
      const assignment = (assignmentData ?? {}) as SearchExperimentAssignment
      rankingVersion = typeof assignment.ranking_version === "string" ? assignment.ranking_version : null
      experimentId = typeof assignment.experiment_id === "string" ? assignment.experiment_id : null
      experimentVariant = experimentId && typeof assignment.variant === "string" ? assignment.variant : null
    }
  }

  let listingsQuery = applyCatalogFilters(
    supabase
      .from("listings_catalog")
      .select(CATALOG_LISTING_SELECT, { count: "exact" })
      .eq("status", "active"),
    filters,
    { color: selectedColorGroup?.variants, city: selectedCityGroup?.variants, mySizes: selectedSizes },
  )

  switch (sort) {
    case "price_asc":
      listingsQuery = listingsQuery.order("price", { ascending: true }).order("published_at", { ascending: false, nullsFirst: false })
      break
    case "price_desc":
      listingsQuery = listingsQuery.order("price", { ascending: false }).order("published_at", { ascending: false, nullsFirst: false })
      break
    case "vip":
      listingsQuery = listingsQuery.order("promotion_tier", { ascending: false }).order("published_at", { ascending: false, nullsFirst: false })
      break
    case "popular":
      listingsQuery = listingsQuery.order("favorites_count", { ascending: false, nullsFirst: false }).order("views_count", { ascending: false, nullsFirst: false }).order("published_at", { ascending: false, nullsFirst: false })
      break
    default:
      listingsQuery = listingsQuery.order("promotion_tier", { ascending: false }).order("featured_slot", { ascending: true, nullsFirst: false }).order("published_at", { ascending: false, nullsFirst: false })
      break
  }

  const rankedArgs = {
    p_query: databaseFilters.query,
    p_category_slug: databaseFilters.categorySlug || null,
    p_item_keywords: databaseFilters.itemKeywords,
    p_brand: brand || null,
    p_size: size || null,
    p_color: color || null,
    p_city: city || null,
    p_condition: condition || null,
    // Ranked search RPC filters by gender only; keep the section as its gender (previous behaviour).
    p_gender: databaseFilters.gender || databaseFilters.section || null,
    p_vip: vip === "1" ? true : null,
    p_min_price: optionalNumber(min_price),
    p_max_price: optionalNumber(max_price),
    p_offset: rangeFrom,
    p_limit: PAGE_SIZE,
    p_ranking_version: rankingVersion,
  }

  const rankedSearchPromise = useRankedSearch
    ? withQueryTimeout(supabase.rpc("search_catalog_ranked", isReadOnlyPreview() ? compactReadOnlyRpcArgs(rankedArgs) : rankedArgs, { get: isReadOnlyPreview() }))
    : Promise.resolve({ data: null, error: null })

  const listingsPromise = useRankedSearch || missingSizes
    ? Promise.resolve({ data: [] as CatalogListing[], count: 0, error: null })
    : withQueryTimeout(listingsQuery.range(rangeFrom, rangeTo))
  const [
    rankedSearchResponse,
    listingsResponse,
    favoritesResponse,
    mySizes,
  ] = await Promise.all([
    rankedSearchPromise,
    listingsPromise,
    user
      ? withQueryTimeout(supabase.from("favorites").select("listing_id").eq("user_id", user.id))
      : Promise.resolve({ data: [] as { listing_id: string }[], error: null }),
    savedSizes,
  ])

  const rankedPayload = (rankedSearchResponse.data ?? null) as RankedSearchPayload | null

  // search_catalog_ranked already calls search_catalog_rescue when the
  // primary match count is zero. A second rescue RPC here doubled latency
  // for precisely the searches most likely to need help.

  const listings = useRankedSearch
    ? Array.isArray(rankedPayload?.items)
      ? rankedPayload.items
      : []
    : (listingsResponse.data ?? []) as CatalogListing[]
  const totalCount = useRankedSearch
    ? Math.max(0, Number(rankedPayload?.total_count ?? 0))
    : listingsResponse.count ?? 0
  const rescueMode = useRankedSearch && typeof rankedPayload?.rescue_mode === "string"
    ? rankedPayload.rescue_mode
    : "none"
  const resolvedQuery = useRankedSearch && typeof rankedPayload?.resolved_query === "string"
    ? rankedPayload.resolved_query
    : ""
  const rescueMessage = rescueMode !== "none" ? rescueLabel(rescueMode, resolvedQuery, q) : ""
  const sizes = filterOptions.sizes

  const queryError = rankedSearchResponse.error || listingsResponse.error
  if (favoritesResponse.error) console.warn("catalog_favorites_unavailable", favoritesResponse.error.message)

  if (queryError) {
    console.error("catalog_data_failed", {
      code: queryError.code,
      message: queryError.message || "upstream_request_failed",
      page,
      sort,
    })
    // Preserve route availability and show an explicit retry state below.
  }

  // Empty search result: show a clearly separate browse recommendation set.
  // These are NOT query matches and MUST NOT affect the zero-result count,
  // analytics search attribution, paging or the canonical URL.
  let suggestedListings: CatalogListing[] = []
  if (!queryError && !mySizeActive && q && totalCount === 0 && page === 1) {
    let suggestedQuery = supabase.from("listings_catalog")
      .select(CATALOG_LISTING_SELECT)
      .eq("status", "active")
    if (vip === "1") suggestedQuery = suggestedQuery.eq("is_vip", true)
    if (sale_type) suggestedQuery = suggestedQuery.eq("sale_type", sale_type)
    const { data: suggestions, error: suggestError } = await withQueryTimeout(
      suggestedQuery
        .order("promotion_tier", { ascending: false })
        .order("featured_slot", { ascending: true, nullsFirst: false })
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(8),
      5000,
    ).catch(() => ({ data: null, error: { message: "suggestions_timeout" } }))
    if (suggestError) {
      console.warn("catalog_empty_suggestions_unavailable", suggestError.message)
    } else suggestedListings = (suggestions ?? []) as CatalogListing[]
  }

  const recentParams = new URLSearchParams(queryParams)
  if (recent === "7") recentParams.delete("recent")
  else recentParams.set("recent", "7")
  recentParams.delete("page")
  const recentHref = buildCatalogUrl(recentParams)

  const categories = CATALOG_SECTION_OPTIONS.map((item) => ({ slug: item.value, name: item.label }))
  const uniqueColors = colorGroups.map((group) => group.label)
  const cityOptions = cityGroups.map((group) => group.label)

  const favoriteIds = (favoritesResponse.data ?? []).map((item) => item.listing_id)
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))
  const landing = landingFromParams(params)
  const catalogSeo = resolveCatalogSeo(params, await getLandingSeoContext(landing))
  // Only perfumery shows sub-category cards. Topic pages (women/dresses, …) are
  // search landings: the owner does not want a row of links to them in the section.
  const showSubcategoryNav = category === "perfume"
  const onlyLandingFilters = landing
    ? Object.keys(filterValuesFromUrl).every((key) => {
        const value = filterValuesFromUrl[key as keyof typeof filterValuesFromUrl]
        return !value || key === "category" || key === "sort" && value === "latest" || key === landing.subcategory?.filterKey
      })
    : false
  const landingEmptyState = landing && onlyLandingFilters && page === 1
    ? {
        title: `${landing.label} — განცხადებები ჯერ არ არის`,
        description: "ამ კატეგორიაში ჯერ არავის განუთავსებია ნივთი. თუ გაქვს გასაყიდი, დაამატე უფასოდ.",
        ctaHref: "/dashboard/listings/new",
        ctaLabel: "განათავსე განცხადება",
      }
    : undefined
  const catalogStructuredData = !queryError && catalogSeo.indexable && page <= totalPages
    ? buildCatalogStructuredData({
        canonicalPath: catalogSeo.canonicalPath,
        title: catalogSeo.title,
        description: catalogSeo.description,
        categoryLabel: catalogSeo.categoryLabel,
        page,
        listings,
      })
    : null

  if (searchId && !queryError) {
    after(async () => {
      const { data: recorded, error: analyticsError } = await supabase.rpc("record_search_impression", {
        p_search_id: searchId,
        p_query: q,
        p_filters: {
          category,
          item_type,
          brand,
          size,
          color,
          city,
          condition,
          gender,
          vip,
          min_price,
          max_price,
          rescue_mode: rescueMode,
          resolved_query: resolvedQuery || null,
          experiment_variant: experimentVariant,
        },
        p_sort: sort,
        p_page: page,
        p_result_count: totalCount,
        p_listing_ids: listings.map((item) => item.id),
      })

      if (analyticsError || recorded !== true) {
        console.error(
          "[search-analytics] impression failed",
          analyticsError?.message || "record_search_impression returned false",
        )
      }
    })
  }

  return (
    <>
      {catalogStructuredData ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(catalogStructuredData) }}
        />
      ) : null}
      <SiteHeader authenticatedUser={user} />
      <main className="min-h-screen bg-bg text-text">
        <section className="ui-container py-7 sm:py-10">
          {!queryError ? <CatalogPageHeader totalCount={totalCount} categorySeo={catalogSeo.headerSeo} hideCount={Boolean(landing)} /> : null}

          {showSubcategoryNav ? (
            <CatalogSubcategoryNav active={landing?.subcategory ?? null} />
          ) : null}

          <CatalogLandingFilters
            mySizes={mySizes}
            categories={categories}
            sizes={sizes ?? []}
            colors={uniqueColors}
            cities={cityOptions}
            brands={filterOptions.brands}
            values={filterValues}
          />
          {!q ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Link href={recentHref}
                aria-current={recent === "7" ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-full border px-4 py-2 text-sm font-semibold transition ${recent === "7" ? "border-brand bg-brand text-white" : "border-brand/20 bg-white text-brand hover:bg-brand-soft"}`}>
                {recent === "7" ? "✓ ბოლო 7 დღეში დამატებული" : "✦ ახალი განცხადებები · 7 დღე"}
              </Link>
              <span className="text-xs text-text-soft">VIP და გამორჩეული განცხადებები ამ ფილტრშიც პრიორიტეტულია.</span>
            </div>
          ) : null}

          {category === "perfume" ? <PerfumeBrandCarousel /> : null}

          {rescueMessage ? (
            <div className="mt-5 rounded-2xl border border-brand/20 bg-brand-soft/55 px-4 py-3 text-sm leading-6 text-text sm:px-5">
              <span className="font-black text-brand">ძებნა გავაფართოვეთ.</span>{" "}
              {rescueMessage}
            </div>
          ) : null}

          <AdSlotRow
            placementKeys={["catalog_top_left", "catalog_top_right"]}
            pagePath={currentPath}
            className="mt-7"
            contained={false}
          />

          {missingSizes ? (
            <p role="status" className="mt-5 rounded-2xl bg-brand-soft p-4 text-brand">
              ამ კატეგორიისთვის შენი ზომები ვერ მოიძებნა.{" "}
              <Link href="/dashboard/profile#my-sizes" className="font-semibold underline">შეამოწმე პროფილი</Link>
            </p>
          ) : queryError ? (
            <section role="alert" className="mt-8 rounded-2xl border border-border bg-surface p-6 text-center">
              <h2 className="text-lg font-bold">განცხადებები დროებით ვერ ჩაიტვირთა</h2>
              <p className="mt-2 text-sm">სერვერთან კავშირი შეფერხებულია. სცადე გვერდის განახლება.</p>
              <a href={currentPath} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 font-bold text-white">ხელახლა ცდა</a>
            </section>
          ) : (listings.length > 0 || !q || page > 1) ? <div className="mt-8">
            <CatalogResultsGrid
              listings={listings}
              currentPath={currentPath}
              favoriteIds={favoriteIds}
              searchId={searchId}
              emptyState={landingEmptyState}
              midSlot={<AdSlotRow placementKeys={["catalog_feed_left", "catalog_feed_right"]} pagePath={currentPath} className={MID_SLOT_CLASS} contained={false} />}
            />
          </div> : null}

          {q && !missingSizes && !queryError && totalCount === 0 && page === 1 ? (
            <section className="mt-8 space-y-4" aria-label="ალტერნატიული განცხადებები">
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-950">
                <h2 className="font-bold">„{q}“ — ზუსტი შედეგი ვერ მოიძებნა</h2>
                <p className="mt-1 leading-6">{mySizeActive ? "სცადე სხვა სიტყვა ან მოხსენი „ჩემი ზომა“." : "შეგიძლიათ შეცვალოთ საძიებო სიტყვა ან ნახოთ სხვა აქტიური ნივთები. ქვემოთ ნაჩვენები განცხადებები არ არის ამ ძიების შედეგები."}</p>
                <Link href="/catalog" className="mt-3 inline-flex font-semibold text-brand underline underline-offset-4">ყველა განცხადების ნახვა →</Link>
              </div>
              {suggestedListings.length > 0 ? (
                <>
                  <h3 className="text-lg font-bold text-text">სხვა ახალი და გამორჩეული ნივთები</h3>
                  <CatalogResultsGrid listings={suggestedListings} currentPath={currentPath} favoriteIds={favoriteIds} />
                </>
              ) : null}
            </section>
          ) : null}

          <div className="mt-10">
            <CatalogPagination page={page} totalPages={totalPages} totalItems={totalCount} pageSize={PAGE_SIZE} pageHref={(nextPage: number) => getCatalogPath(queryParams, nextPage)} hideTotal={Boolean(landing)} />
          </div>
          {catalogSeo.categorySeo && catalogSeo.indexable && page === 1 && !queryError ? <CategorySeoContent seo={catalogSeo.categorySeo} /> : null}
        </section>
      </main>
    </>
  )
}
