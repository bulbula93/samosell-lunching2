import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { hasLocalizedRoute, localeFromPathname, localizeHref, stripLocalePrefix } from "@/lib/i18n/config"
import { createTranslator } from "@/lib/i18n/translate"
import { RU_MESSAGES } from "@/lib/i18n/ru-messages"
import { ROOT_RU_MESSAGES } from "@/lib/i18n/root-ru-messages"
import { CATEGORY_SEO_RU } from "@/lib/i18n/category-seo-ru"
import { buildLanguageAlternates, getCategorySeo } from "@/lib/seo"
import { INDEXABLE_CATALOG_CATEGORIES } from "@/lib/catalog-urls"
import { buildCatalogMetadata } from "@/lib/catalog-seo"

const GEORGIAN = /[ა-ჿ]/
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()

describe("Russian locale routing", () => {
  it("prefixes only routes that have a Russian version", () => {
    expect(localizeHref("/", "ru")).toBe("/ru")
    expect(localizeHref("/catalog", "ru")).toBe("/ru/catalog")
    expect(localizeHref("/catalog/women?page=2", "ru")).toBe("/ru/catalog/women?page=2")
    expect(localizeHref("/listing/abc-123?search_id=x", "ru")).toBe("/ru/listing/abc-123?search_id=x")
    // Untranslated routes stay Georgian instead of linking to a 404.
    expect(localizeHref("/login?next=%2Fdashboard", "ru")).toBe("/login?next=%2Fdashboard")
    expect(localizeHref("/seller/nino", "ru")).toBe("/seller/nino")
    expect(localizeHref("/dashboard/chats", "ru")).toBe("/dashboard/chats")
    // External and protocol-relative URLs are never rewritten.
    expect(localizeHref("https://instagram.com/samo.sell", "ru")).toBe("https://instagram.com/samo.sell")
    expect(localizeHref("//evil.example", "ru")).toBe("//evil.example")
  })

  it("round-trips between locales without double prefixes", () => {
    expect(localizeHref("/ru/catalog/men", "ru")).toBe("/ru/catalog/men")
    expect(localizeHref("/ru/catalog/men", "ka")).toBe("/catalog/men")
    expect(localizeHref("/ru", "ka")).toBe("/")
    expect(stripLocalePrefix("/ru/listing/x")).toBe("/listing/x")
    expect(stripLocalePrefix("/rules")).toBe("/rules")
    expect(localeFromPathname("/ru")).toBe("ru")
    expect(localeFromPathname("/rules")).toBe("ka")
    expect(hasLocalizedRoute("/catalog/women", "ru")).toBe(true)
    expect(hasLocalizedRoute("/catalog/women/extra", "ru")).toBe(false)
  })
})

describe("hreflang and canonical", () => {
  it("emits a reciprocal ka/ru/x-default set with a self-referencing canonical", () => {
    const ka = buildLanguageAlternates("/catalog/women", "ka")
    const ru = buildLanguageAlternates("/catalog/women", "ru")
    expect(ka.canonical).toBe("https://samosell.ge/catalog/women")
    expect(ru.canonical).toBe("https://samosell.ge/ru/catalog/women")
    expect(ka.languages).toEqual(ru.languages)
    expect(ka.languages).toEqual({
      ka: "https://samosell.ge/catalog/women",
      ru: "https://samosell.ge/ru/catalog/women",
      "x-default": "https://samosell.ge/catalog/women",
    })
  })

  it("keeps Georgian catalog metadata unchanged except for added alternates", () => {
    const metadata = buildCatalogMetadata({ category: "women" })
    expect(metadata.alternates?.canonical).toBe("https://samosell.ge/catalog/women")
    expect(metadata.title).toBe(getCategorySeo("women")?.title)
    const ru = buildCatalogMetadata({ category: "women" }, "ru")
    expect(ru.alternates?.canonical).toBe("https://samosell.ge/ru/catalog/women")
    expect(String(ru.title)).not.toMatch(GEORGIAN)
    expect(String(ru.description)).not.toMatch(GEORGIAN)
  })

  it("has Russian landing copy for every indexable category", () => {
    for (const { value } of INDEXABLE_CATALOG_CATEGORIES) {
      const seo = CATEGORY_SEO_RU[value]
      expect(seo, value).toBeTruthy()
      expect(JSON.stringify(seo)).not.toMatch(GEORGIAN)
      for (const link of seo.guide.related) expect(hasLocalizedRoute(link.href, "ru"), link.href).toBe(true)
    }
  })
})

describe("Russian messages", () => {
  it("translates every key into Russian with the same placeholders", () => {
    for (const [key, value] of Object.entries(RU_MESSAGES)) {
      expect(value, key).not.toMatch(GEORGIAN)
      expect(placeholders(value), key).toEqual(placeholders(key))
    }
    for (const [key, value] of Object.entries(ROOT_RU_MESSAGES)) expect(RU_MESSAGES[key]).toBe(value)
  })

  it("covers every literal passed to t() in the translated public pages", () => {
    const files = [
      "app/catalog/catalog-view.tsx",
      "app/listing/[slug]/listing-view.tsx",
      "components/layout/MarketplaceHeader.tsx",
      "components/layout/MobileNavigation.tsx",
      "components/layout/MobileBottomNavigation.tsx",
      "components/layout/MarketplaceSearch.tsx",
      "components/layout/SiteFooter.tsx",
      "components/listings/CatalogFilterFields.tsx",
      "components/listings/CatalogLandingFilters.tsx",
      "components/listings/MobileFiltersDrawer.tsx",
      "components/listings/MarketplaceProductCard.tsx",
      "components/listings/ListingOverviewCard.tsx",
      "components/listings/MobileListingActionBar.tsx",
      "components/home/HomeSearchHeroSection.tsx",
      "components/home/HomeHowItWorks.tsx",
      "components/privacy/BrowserConsentPanel.tsx",
    ]
    const missing: string[] = []
    for (const file of files) {
      for (const match of readFileSync(file, "utf8").matchAll(/\bt\(("(?:[^"\\]|\\.)*")/g)) {
        const key = JSON.parse(match[1]) as string
        if (GEORGIAN.test(key) && !(key in RU_MESSAGES)) missing.push(`${file}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })

  it("falls back to Georgian for unknown text and interpolates both locales", () => {
    const ru = createTranslator("ru", RU_MESSAGES)
    const ka = createTranslator("ka", RU_MESSAGES)
    expect(ru("ზომა")).toBe("Размер")
    expect(ka("ზომა")).toBe("ზომა")
    expect(ru("უცნობი ტექსტი ⟂")).toBe("უცნობი ტექსტი ⟂")
    expect(ru("გვერდი {page} / {total}", { page: 2, total: 5 })).toBe("Страница 2 / 5")
    expect(ka("გვერდი {page} / {total}", { page: 2, total: 5 })).toBe("გვერდი 2 / 5")
  })
})

describe("Russian routes", () => {
  it("are thin wrappers over the shared Georgian views", () => {
    expect(readFileSync("app/ru/page.tsx", "utf8")).toContain('<HomeView locale="ru" />')
    expect(readFileSync("app/ru/page.tsx", "utf8")).toContain("export const revalidate = 600")
    expect(readFileSync("app/ru/catalog/[category]/page.tsx", "utf8")).toContain('setRequestLocale("ru")')
    expect(readFileSync("app/ru/listing/[slug]/page.tsx", "utf8")).toContain('locale="ru"')
    const proxy = readFileSync("proxy.ts", "utf8")
    expect(proxy).toContain("stripLocalePrefix(pathname)")
    expect(readFileSync("next.config.ts", "utf8")).toContain('{ key: "Content-Language", value: "ru" }')
  })

  it("revalidates the Russian homepage wherever the Georgian one is revalidated", () => {
    for (const file of [
      "app/admin/actions.ts",
      "app/dashboard/listings/actions.ts",
      "app/dashboard/listings/form-actions.ts",
      "app/favorites/actions.ts",
      "lib/public-marketplace-invalidation.ts",
    ]) {
      const source = readFileSync(file, "utf8")
      expect(source.match(/revalidatePath\("\/ru"\)/g)?.length, file).toBe(source.match(/revalidatePath\("\/"\)/g)?.length)
    }
  })
})
