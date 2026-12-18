import { readFileSync } from "node:fs"
import { join } from "node:path"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import CatalogSubcategoryNav from "@/components/listings/CatalogSubcategoryNav"
import CatalogLandingFilters from "@/components/listings/CatalogLandingFilters"
import CatalogPageHeader from "@/components/listings/CatalogPageHeader"
import CatalogResultsGrid from "@/components/listings/CatalogResultsGrid"
import { buildCatalogMetadata, LANDING_PARAM } from "@/lib/catalog-seo"
import { applyCatalogFilters, resolveCatalogState } from "@/lib/catalog-page"
import {
  INDEXABLE_CATALOG_CATEGORIES,
  NEW_CATALOG_LANDINGS,
  buildCatalogUrl,
  getCatalogRedirectPath,
  getCatalogSubcategory,
  legacyCatalogRedirect,
  routeFromCatalogPath,
} from "@/lib/catalog-urls"
import { CATEGORY_SEO, LANDING_SEO } from "@/lib/seo"
import { allowedListingSizeTypes } from "@/lib/marketplace-options"

const MIN = 8
const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8")

function landingParams(key: string, extra: Record<string, string | string[]> = {}) {
  const landing = NEW_CATALOG_LANDINGS.find((item) => item.key === key)!
  return {
    category: landing.parent,
    ...(landing.subcategory ? { [landing.subcategory.filterKey]: landing.subcategory.filterValue } : {}),
    ...extra,
    [LANDING_PARAM]: key,
  }
}

describe("sub-category routing", () => {
  it("resolves valid nested paths and rejects unknown ones", () => {
    expect(routeFromCatalogPath("/catalog/perfume/women")?.subcategory?.filterValue).toBe("women")
    expect(routeFromCatalogPath("/catalog/perfume/lipsticks")?.subcategory?.filterValue).toBe("lipstick")
    expect(routeFromCatalogPath("/catalog/perfume/cosmetics")?.subcategory?.filterValue).toBe("cosmetics")
    expect(routeFromCatalogPath("/catalog/cosmetics")).toBeNull()
    expect(routeFromCatalogPath("/catalog/perfume/kids")).toBeNull()
    expect(routeFromCatalogPath("/catalog/women/women")).toBeNull()
    expect(routeFromCatalogPath("/catalog/perfume/women/extra")).toBeNull()
  })

  it("builds clean sub-category URLs from a single matching filter", () => {
    expect(buildCatalogUrl(new URLSearchParams("category=perfume&gender=women"))).toBe("/catalog/perfume/women")
    expect(buildCatalogUrl(new URLSearchParams("category=perfume&gender=unisex&brand=Dior"))).toBe("/catalog/perfume/unisex?brand=Dior")
    expect(buildCatalogUrl(new URLSearchParams("category=perfume&item_type=mascara"))).toBe("/catalog/perfume/mascara")
    // A product type wins over the audience.
    expect(buildCatalogUrl(new URLSearchParams("category=perfume&gender=women&item_type=lipstick"))).toBe("/catalog/perfume/lipsticks?gender=women")
    expect(buildCatalogUrl(new URLSearchParams("category=perfume&gender=kids"))).toBe("/catalog/perfume?gender=kids")
    expect(buildCatalogUrl(new URLSearchParams("category=perfume&gender=women&gender=men"))).toBe("/catalog/perfume?gender=women&gender=men")
    // Clothing sections are untouched.
    expect(buildCatalogUrl(new URLSearchParams("category=women&gender=women"))).toBe("/catalog/women?gender=women")
  })

  it("redirects old query URLs once and never rewrites sub-category paths", () => {
    expect(getCatalogRedirectPath("/catalog", new URLSearchParams("category=perfume&gender=men"))).toBe("/catalog/perfume/men")
    expect(getCatalogRedirectPath("/catalog/perfume/men", new URLSearchParams("category=women"))).toBeNull()
    // The existing perfume page keeps its query variants as they were.
    expect(getCatalogRedirectPath("/catalog/perfume", new URLSearchParams("gender=women"))).toBeNull()
  })
})

describe("existing SEO is unchanged", () => {
  it("keeps the always-indexable list and /catalog/perfume metadata", () => {
    expect(INDEXABLE_CATALOG_CATEGORIES.map((item) => item.value)).toEqual(["women", "men", "kids", "footwear", "bags", "vintage", "accessories", "perfume"])
    const meta = buildCatalogMetadata({ category: "perfume" })
    expect(meta.title).toBe(CATEGORY_SEO.perfume.title)
    expect(meta.robots).toEqual({ index: true, follow: true })
    expect(meta.alternates?.canonical).toBe("https://samosell.ge/catalog/perfume")
    expect(buildCatalogMetadata({ category: "perfume", gender: "women" }).robots).toEqual({ index: false, follow: true })
  })

  it("ignores a landing marker that does not come from a route", () => {
    expect(read("app", "catalog", "page.tsx")).toContain("LANDING_PARAM]: _ignored")
    expect(read("app", "catalog", "[category]", "page.tsx")).toContain("LANDING_PARAM]: _ignored")
  })
})

describe("new landing SEO", () => {
  it("uses the requested women perfume title", () => {
    expect(LANDING_SEO["perfume/women"].title).toBe("ქალის სუნამოები საქართველოში")
  })

  it("has unique titles, H1s and descriptions across old and new pages", () => {
    const all = [...Object.values(CATEGORY_SEO), ...Object.values(LANDING_SEO)]
    for (const key of ["title", "h1", "description", "intro"] as const) {
      expect(new Set(all.map((seo) => seo[key])).size).toBe(all.length)
    }
    expect(Object.keys(LANDING_SEO).sort()).toEqual(NEW_CATALOG_LANDINGS.map((item) => item.key).sort())
  })

  it.each(NEW_CATALOG_LANDINGS)("indexes $key only with enough inventory", ({ key, path }) => {
    const enough = buildCatalogMetadata(landingParams(key), { inventory: MIN, minInventory: MIN })
    expect(enough.robots).toEqual({ index: true, follow: true })
    expect(enough.alternates?.canonical).toBe(`https://samosell.ge${path}`)
    expect(enough.title).toBe(LANDING_SEO[key].title)

    for (const inventory of [0, MIN - 1, undefined]) {
      const thin = buildCatalogMetadata(landingParams(key), { inventory, minInventory: MIN })
      expect(thin.robots).toEqual({ index: false, follow: true })
      expect(thin.alternates?.canonical).toBe(`https://samosell.ge${path}`)
    }
  })

  it.each<Record<string, string>>([{ brand: "Dior" }, { sort: "price_asc" }, { size: "50 ml" }, { min_price: "10" }, { page: "1" }, { category_query: "men" }])(
    "noindexes faceted variants of a full landing %j",
    (extra) => {
      const meta = buildCatalogMetadata(landingParams("perfume/women", extra), { inventory: 100, minInventory: MIN })
      expect(meta.robots).toEqual({ index: false, follow: true })
      expect(meta.alternates?.canonical).toBe("https://samosell.ge/catalog/perfume/women")
    },
  )

  it("gives page 2 of a full landing its own canonical", () => {
    const meta = buildCatalogMetadata(landingParams("perfume/cosmetics", { page: "2" }), { inventory: 100, minInventory: MIN })
    expect(meta.alternates?.canonical).toBe("https://samosell.ge/catalog/perfume/cosmetics?page=2")
  })

  it("keeps new landings out of the sitemap unless they qualify", () => {
    const sitemap = read("app", "sitemap.ts")
    expect(sitemap).toContain("getIndexableLandingPaths")
    const gate = read("lib", "catalog-landing-server.ts")
    expect(gate).toContain("MIN_INDEXABLE_LANDING_LISTINGS = 8")
  })
})

describe("filters reuse existing data", () => {
  function recorder() {
    const calls: string[] = []
    const query: Record<string, (...args: unknown[]) => unknown> = {}
    for (const method of ["or", "eq", "in", "gte", "lte"]) {
      query[method] = (...args: unknown[]) => { calls.push(`${method}:${args.join("=")}`); return query }
    }
    return { query, calls }
  }

  it("filters perfume audience by gender and excludes cosmetics there", () => {
    const { query, calls } = recorder()
    applyCatalogFilters(query, { category: "perfume", gender: "women" })
    expect(calls).toEqual([
      "eq:category_slug=perfume",
      "or:material.is.null,material.not.in.(lipstick,mascara,foundation,other)",
      "eq:gender=women",
    ])
  })

  it("filters all cosmetics and single types inside perfumery by stored type", () => {
    const all = recorder()
    applyCatalogFilters(all.query, { category: "perfume", item_type: "cosmetics" })
    expect(all.calls).toEqual(["eq:category_slug=perfume", "in:material=lipstick,mascara,foundation,other"])
    const one = recorder()
    applyCatalogFilters(one.query, { category: "perfume", item_type: "lipstick" })
    expect(one.calls).toEqual(["eq:category_slug=perfume", "eq:material=lipstick"])
  })

  it("keeps perfume volume sizes", () => {
    expect(allowedListingSizeTypes("perfume", "women")).toEqual(["perfume"])
  })

  it("accepts only known perfume/cosmetics types on create and edit", () => {
    const actions = read("app", "dashboard", "listings", "form-actions.ts")
    expect(actions).toContain('=== "perfume" &&')
    expect(actions).toContain("!COSMETICS_TYPE_VALUES.has(typedMaterial)")
    expect(read("components", "dashboard", "CreateListingWizard.tsx")).toContain('legend="პროდუქტის ტიპი"')
    expect(read("components", "dashboard", "CreateListingForm.tsx")).toContain('legend="პროდუქტის ტიპი"')
    expect(read("components", "dashboard", "CreateListingWizard.tsx")).toContain('label="კოსმეტიკის ტიპი"')
    expect(read("components", "dashboard", "CreateListingForm.tsx")).toContain('label="კოსმეტიკის ტიპი"')
  })
})

describe("visual pieces", () => {
  it("renders crawlable perfume cards with cosmetics inside, no counts", () => {
    render(<CatalogSubcategoryNav active={getCatalogSubcategory("perfume", "men")} />)
    const links = screen.getAllByRole("link")
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/catalog/perfume", "/catalog/perfume/women", "/catalog/perfume/men", "/catalog/perfume/unisex", "/catalog/perfume/cosmetics",
    ])
    expect(screen.getByRole("link", { name: "მამაკაცის სუნამოები" })).toHaveAttribute("aria-current", "page")
    for (const link of links) expect(link.textContent).not.toMatch(/\d/)
  })

  it("shows cosmetics types on cosmetics pages with a way back", () => {
    render(<CatalogSubcategoryNav active={getCatalogSubcategory("perfume", "mascara")} />)
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/catalog/perfume", "/catalog/perfume/cosmetics", "/catalog/perfume/lipsticks", "/catalog/perfume/mascara", "/catalog/perfume/foundation",
    ])
    expect(screen.getByRole("link", { name: "ტუში" })).toHaveAttribute("aria-current", "page")
  })

  it("redirects the short-lived /catalog/cosmetics URLs into perfumery", () => {
    expect(legacyCatalogRedirect("/catalog/cosmetics")).toBe("/catalog/perfume/cosmetics")
    expect(legacyCatalogRedirect("/catalog/cosmetics/mascara")).toBe("/catalog/perfume/mascara")
    expect(legacyCatalogRedirect("/catalog/perfume")).toBeNull()
  })

  it("hides the listing count on new landings", () => {
    render(<CatalogPageHeader totalCount={3} categorySeo={LANDING_SEO["perfume/mascara"]} hideCount />)
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("ტუში")
    expect(screen.queryByText(/ნივთი/)).toBeNull()
  })

  it("shows a short empty state with a post-listing button", () => {
    render(<CatalogResultsGrid listings={[]} currentPath="/catalog/cosmetics" favoriteIds={[]} emptyState={{ title: "ცარიელია", description: "აღწერა", ctaHref: "/dashboard/listings/new", ctaLabel: "განათავსე განცხადება" }} />)
    expect(screen.getByRole("link", { name: "განათავსე განცხადება" })).toHaveAttribute("href", "/dashboard/listings/new")
  })
})

describe("collapsed desktop filters", () => {
  it.each(["perfume", "women"])("keeps My Size inside the same card and outside the collapsible %s fields", category => {
    const { filters, sort } = resolveCatalogState({ category })
    const { container } = render(
      <CatalogLandingFilters categories={[]} sizes={[]} colors={[]} cities={[]} values={{ ...filters, sort }} />
    )
    const link = screen.getByRole("link", { name: /ჩემი ზომა/ })
    const form = container.querySelector("form")!
    expect(link.closest(".ui-card")).toContainElement(form)
    expect(link.closest("details")).toBeNull()
    expect(Boolean(form.closest("details"))).toBe(category === "perfume")
  })
})

describe("cosmetics 'other' type", () => {
  it("offers სხვა as a valid type without creating a landing page", async () => {
    const { COSMETICS_ITEM_OPTIONS, COSMETICS_TYPE_VALUES } = await import("@/lib/catalog-taxonomy")
    expect(COSMETICS_ITEM_OPTIONS.at(-1)).toMatchObject({ value: "other", label: "სხვა" })
    expect(COSMETICS_TYPE_VALUES.has("other")).toBe(true)
    expect(getCatalogSubcategory("perfume", "other")).toBeNull()
  })
})
