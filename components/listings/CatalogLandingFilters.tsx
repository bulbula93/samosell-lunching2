
import { buildCatalogUrl, catalogFilterResetHref } from "@/lib/catalog-urls"
import Link from "next/link"
import CatalogFilterFields, {
  type CatalogFilterOptions,
  type CatalogFilterValues,
} from "@/components/listings/CatalogFilterFields"
import MobileFiltersDrawer from "@/components/listings/MobileFiltersDrawer"
import { getCatalogItemLabel } from "@/lib/catalog-taxonomy"
import { conditionLabel } from "@/lib/listings"
import { ka } from "@/lib/i18n/ka"
import { getServerI18n } from "@/lib/i18n/server"

type FilterKey = keyof CatalogFilterValues

function buildCatalogHref(values: CatalogFilterValues) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value && !(key === "sort" && value === "latest")) params.set(key, value)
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
}: CatalogFilterOptions & { values: CatalogFilterValues }) {
  const { t, href } = getServerI18n()
  const options = { categories, sizes, colors, cities, brands }
  const chips: Array<{ key: FilterKey | "price"; label: string }> = []
  if (values.q) chips.push({ key: "q", label: `${t("ძებნა")}: ${values.q}` })
  if (values.item_type) chips.push({ key: "item_type", label: t(getCatalogItemLabel(values.item_type)) })
  if (values.brand) chips.push({ key: "brand", label: values.brand })
  if (values.size) chips.push({ key: "size", label: `${t(values.category === "perfume" ? "მოცულობა" : "ზომა")} ${values.size}` })
  if (values.condition) {
    const perfumeLabels: Record<string, string> = { new: "ახალი / გაუხსნელი", like_new: "გახსნილი, თითქმის სავსე", good: "გამოყენებული", fair: "ნაწილობრივ დარჩენილი" }
    chips.push({ key: "condition", label: t(values.category === "perfume" ? perfumeLabels[values.condition] || conditionLabel(values.condition) : conditionLabel(values.condition)) })
  }
  if (values.city) chips.push({ key: "city", label: t(values.city) })
  if (values.color) chips.push({ key: "color", label: t(values.color) })
  if (values.gender) {
    const genderLabels: Record<string, string> = {
      women: "ქალებისთვის",
      men: "მამაკაცებისთვის",
      unisex: "უნისექსი",
      kids: "ბავშვებისთვის",
    }
    chips.push({ key: "gender", label: t(genderLabels[values.gender] || values.gender) })
  }
  if (values.vip === "1") chips.push({ key: "vip", label: "VIP" })
  if (values.recent === "7") chips.push({ key: "recent", label: t("ბოლო 7 დღე") })
  if (values.sale_type === "gift") chips.push({ key: "sale_type", label: `🎁 ${t("ჩუქება")}` })
  if (values.min_price || values.max_price) chips.push({ key: "price", label: `${values.min_price || "0"}–${values.max_price || "∞"} ₾` })
  const activeCount = chips.filter((chip) => chip.key !== "q").length

  return (
    <section aria-label={t("კატალოგის ფილტრები")} className="mt-6">
      <MobileFiltersDrawer options={options} values={values} activeCount={activeCount} />

      <form action={href("/catalog")} className="ui-card hidden p-3 lg:block">
        {values.recent === "7" ? <input type="hidden" name="recent" value="7" /> : null}
        <div className="mb-3 flex items-end gap-3">
          <label className="min-w-0 flex-1">
            <span className="mb-1.5 block text-xs font-semibold text-text-soft">{t("ძებნა")}</span>
            <input
              type="search"
              name="q"
              defaultValue={values.q}
              placeholder={t(ka.nav.searchPlaceholder)}
              className="ui-input"
            />
          </label>
          <button type="submit" className="ui-btn-primary shrink-0 !font-semibold">{t(ka.catalog.apply)}</button>
          <Link href={href(catalogFilterResetHref(values))} className="ui-btn-secondary shrink-0 !font-semibold">{t(ka.catalog.clear)}</Link>
        </div>
        <CatalogFilterFields
          key={`${values.category}:${values.item_type}:${values.size}`}
          options={options}
          values={values}
        />
      </form>

      {chips.length > 0 ? (
        <div
          className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:mt-4 lg:flex-wrap lg:overflow-visible lg:px-0 lg:pb-0"
          aria-label={t("აქტიური ფილტრები")}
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
                href={href(buildCatalogHref(nextValues))}
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-brand/20 bg-brand-soft/55 px-4 text-xs font-semibold text-brand transition hover:bg-brand-soft"
                aria-label={t("{label} ფილტრის მოხსნა", { label: chip.label })}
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
