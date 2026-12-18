
import { buildCatalogUrl, catalogFilterResetHref, getCatalogSubcategories } from "@/lib/catalog-urls"
import Link from "next/link"
import CatalogFilterFields, {
  type CatalogFilterOptions,
  type CatalogFilterValues,
} from "@/components/listings/CatalogFilterFields"
import MobileFiltersDrawer from "@/components/listings/MobileFiltersDrawer"
import { getCatalogItemLabel } from "@/lib/catalog-taxonomy"
import { conditionLabel } from "@/lib/listings"
import { ka } from "@/lib/i18n/ka"
import { MY_SIZE, sizeSetupHref } from "@/lib/catalog-my-size"

type FilterKey = keyof CatalogFilterValues

function buildCatalogHref(values: CatalogFilterValues) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value && !(key === "sort" && value === "latest" && !values.q)) params.set(key, value)
  }
  return buildCatalogUrl(params)
}

export default function CatalogLandingFilters({
  categories,
  sizes,
  colors,
  cities,
  brands,
  values,
  mySizes = [],
  signedIn = false,
}: CatalogFilterOptions & { values: CatalogFilterValues; mySizes?: string[]; signedIn?: boolean }) {
  const options = { categories, sizes, colors, cities, brands }
  const needsSetup = mySizes.length === 0
  const active = values.size === MY_SIZE && !needsSetup
  const mySizeLabel = ["ჩემი ზომა", mySizes.join(", ")].filter(Boolean).join(" · ")
  const chips: Array<{ key: FilterKey | "price"; label: string }> = []
  if (values.q) chips.push({ key: "q", label: `ძებნა: ${values.q}` })
  // On a topic page the removable chip is the way back to the whole section.
  const topicPage = values.topic ? getCatalogSubcategories(values.category).find((item) => item.filterKey === "topic" && item.filterValue === values.topic) : undefined
  if (topicPage) chips.push({ key: "topic", label: topicPage.label })
  if (values.item_type) chips.push({ key: "item_type", label: getCatalogItemLabel(values.item_type) })
  if (values.brand) chips.push({ key: "brand", label: values.brand })
  if (values.size && !active) chips.push({ key: "size", label: values.size === MY_SIZE ? "ჩემი ზომა" : `${values.category === "perfume" ? "მოცულობა" : "ზომა"} ${values.size}` })
  if (values.condition) {
    const perfumeLabels: Record<string, string> = { new: "ახალი / გაუხსნელი", like_new: "გახსნილი, თითქმის სავსე", good: "გამოყენებული", fair: "ნაწილობრივ დარჩენილი" }
    chips.push({ key: "condition", label: values.category === "perfume" ? perfumeLabels[values.condition] || conditionLabel(values.condition) : conditionLabel(values.condition) })
  }
  if (values.city) chips.push({ key: "city", label: values.city })
  if (values.color) chips.push({ key: "color", label: values.color })
  if (values.gender) {
    const genderLabels: Record<string, string> = {
      women: "ქალებისთვის",
      men: "მამაკაცებისთვის",
      unisex: "უნისექსი",
      kids: "ბავშვებისთვის",
      adult: "ზრდასრულებისთვის",
    }
    chips.push({ key: "gender", label: genderLabels[values.gender] || values.gender })
  }
  if (values.vip === "1") chips.push({ key: "vip", label: "VIP" })
  if (values.recent === "7") chips.push({ key: "recent", label: "ბოლო 7 დღე" })
  if (values.sale_type === "gift") chips.push({ key: "sale_type", label: "🎁 ჩუქება" })
  if (values.min_price || values.max_price) chips.push({ key: "price", label: `${values.min_price || "0"}–${values.max_price || "∞"} ₾` })
  const activeCount = chips.filter((chip) => chip.key !== "q").length + Number(active)
  const collapsed = values.category === "perfume"
  const renderForm = (className: string) => (
    <form action="/catalog" className={className}>
      {values.topic ? <input type="hidden" name="topic" value={values.topic} /> : null}
      {values.recent === "7" ? <input type="hidden" name="recent" value="7" /> : null}
      {/* The header search is the only search field; the current query rides along here so applying filters keeps it. */}
      {values.q ? <input type="hidden" name="q" value={values.q} /> : null}
      <div className={`flex min-w-0 items-center justify-between gap-3 ${collapsed ? "" : "order-3"}`}>
        <p className={`min-w-0 truncate text-sm font-semibold text-text-soft ${!values.q && !collapsed ? "invisible xl:visible" : ""}`}>
          {values.q ? <>ძებნა: <span className="text-text">{values.q}</span></> : "ძებნა ზედა ველიდან — ფილტრები შენარჩუნდება"}
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="submit" className="ui-btn-primary shrink-0 !font-semibold">{ka.catalog.apply}</button>
          <Link href={catalogFilterResetHref(values)} className="ui-btn-secondary shrink-0 !font-semibold">{ka.catalog.clear}</Link>
        </div>
      </div>
      <div className={collapsed ? "min-w-0" : "contents"}>
        <CatalogFilterFields
          key={`${values.category}:${values.item_type}:${values.size}:${values.gender}`}
          options={options}
          values={values}
        />
      </div>
    </form>
  )

  return (
    <section aria-label="კატალოგის ფილტრები" className="mt-6">
      <div className={`ui-card grid grid-cols-1 items-center gap-3 p-3 ${collapsed ? "lg:grid-cols-[16rem_minmax(0,1fr)]" : "lg:grid-cols-[auto_16rem_minmax(0,1fr)]"}`}>
        <Link
          href={needsSetup ? sizeSetupHref(values.category, signedIn) : buildCatalogHref({ ...values, size: active ? "" : MY_SIZE })}
          prefetch={false}
          aria-current={active ? "true" : undefined}
          aria-label={needsSetup ? "ჩემი ზომა — ზომების შეყვანა" : active ? `${mySizeLabel} ფილტრის მოხსნა` : mySizeLabel}
          className={`inline-flex min-h-14 w-full min-w-0 items-center gap-2 rounded-2xl px-4 py-3 text-base font-bold shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand max-[360px]:gap-1.5 max-[360px]:px-3 lg:min-h-11 lg:self-stretch lg:rounded-xl lg:px-3 lg:py-1.5 lg:text-sm ${collapsed ? "" : "lg:order-2"} ${active ? "bg-brand text-white hover:bg-brand-hover" : "bg-accent text-text hover:bg-accent-hover"}`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
            <path d="m3 15 12-12 6 6-12 12zM6 12l2 2m1-5 3 3m0-6 2 2" />
          </svg>
          <span className="shrink-0">ჩემი ზომა</span>
          {mySizes.length > 0 ? (
            <span className="min-w-0 rounded-lg bg-white/90 px-2 py-1 text-center text-sm font-extrabold text-text [overflow-wrap:anywhere] max-[360px]:text-xs">
              {mySizes.slice(0, 2).join(", ")}{mySizes.length > 2 ? ` +${mySizes.length - 2}` : ""}
            </span>
          ) : null}
          {needsSetup ? (
            <span aria-hidden="true" className="ml-auto grid size-8 place-items-center rounded-full bg-white/90 text-xl leading-none text-brand">+</span>
          ) : (
            <span aria-hidden="true" className={`ml-auto flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${active ? "justify-end bg-accent" : "bg-black/35"}`}>
              <span className="grid size-5 place-items-center rounded-full bg-white text-brand shadow-sm">
                {active ? <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3 8 3 3 7-7" /></svg> : null}
              </span>
            </span>
          )}
        </Link>
        <MobileFiltersDrawer options={options} values={values} activeCount={activeCount} />

        {collapsed ? (
          // Perfumery: the large panel stays behind one button on desktop
          // (mobile already uses the drawer button). Native <details>, no client JS.
          <details className="group/filters hidden lg:block lg:open:col-span-full">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-2xl border border-line bg-white px-4 py-2 text-sm font-semibold text-text transition hover:border-brand/35 hover:bg-brand-soft/45 hover:text-brand [&::-webkit-details-marker]:hidden">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 text-brand" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
              <span>{ka.catalog.filters}</span>
              {activeCount > 0 ? (
                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-brand px-2 text-xs font-bold text-white" aria-label={`${activeCount} აქტიური`}>{activeCount}</span>
              ) : null}
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 text-text-soft transition group-open/filters:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 9 6 6 6-6" /></svg>
            </summary>
            {renderForm("mt-3 grid gap-3")}
          </details>
        ) : (
          renderForm("hidden lg:contents")
        )}
      </div>

      {chips.length > 0 ? (
        <div
          className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:mt-4 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0"
          aria-label="აქტიური ფილტრები"
        >
          {chips.map((chip) => {
            const nextValues = { ...values }
            if (chip.key === "price") {
              nextValues.min_price = ""
              nextValues.max_price = ""
            } else {
              nextValues[chip.key] = chip.key === "sort" ? "latest" : ""
            }
            if (chip.key === "q" && nextValues.sort === "relevance") {
              nextValues.sort = "latest"
            }
            return (
              <Link
                key={`${chip.key}-${chip.label}`}
                href={buildCatalogHref(nextValues)}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-brand/20 bg-brand-soft/55 px-4 text-xs font-semibold text-brand transition hover:bg-brand-soft"
                aria-label={`${chip.label} ფილტრის მოხსნა`}
              >
                {chip.label}<span aria-hidden="true">×</span>
              </Link>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}
