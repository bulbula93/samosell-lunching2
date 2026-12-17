import { PGlite } from "@electric-sql/pglite"
import { readFileSync } from "node:fs"
import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }))
import CatalogSubcategoryNav from "@/components/listings/CatalogSubcategoryNav"
import CatalogLandingFilters from "@/components/listings/CatalogLandingFilters"
import { minIndexableListings } from "@/lib/catalog-landing-server"
import { applyCatalogFilters, resolveCatalogState } from "@/lib/catalog-page"
import { buildCatalogMetadata, LANDING_PARAM } from "@/lib/catalog-seo"
import { buildCatalogUrl, CATALOG_SUBCATEGORIES, CATALOG_TOPICS, getCatalogRedirectPath, getCatalogSubcategory, NEW_CATALOG_LANDINGS } from "@/lib/catalog-urls"

const topicPages = CATALOG_SUBCATEGORIES.filter((item) => item.filterKey === "topic")

function clauses(filters: Record<string, string>) {
  const calls: string[] = []
  const query: Record<string, (...args: string[]) => unknown> = {}
  for (const method of ["or", "eq", "in", "gte", "lte"]) query[method] = (...args) => { calls.push(`${method}:${args.join("=")}`); return query }
  applyCatalogFilters(query, filters)
  return calls
}

describe("topic pages", () => {
  it("defines one rule per page and no duplicate pages", () => {
    expect(topicPages.map((item) => `${item.parent}/${item.slug}`)).toEqual([
      "women/dresses", "women/jackets", "women/trousers", "women/jeans", "women/zara", "footwear/boots",
    ])
    expect(Object.keys(CATALOG_TOPICS).sort()).toEqual(topicPages.map((item) => item.filterValue).sort())
  })

  it("matches titles and the brand, never descriptions", async () => {
    const db = new PGlite()
    await db.exec("create table l(title text, brand_name text)")
    const rows: [string, string | null][] = [
      ["საღამოს კაბა", null], ["Self portrait dress", null], ["ქვედაბოლო", null], ["Zara-ს ჯინსის კაბა", "Zara"],
      ["ზარას შავი ჯინსი", null], ["კლასიკური შარვალი", null], ["ჯინსის შარვალი", null], ["Джинсовая куртка", null],
      ["პალტო", "Zara"], ["ნატურალური ტყავის კაზაჩოკები", null], ["ბოტასი", null],
    ]
    for (const row of rows) await db.query("insert into l values ($1,$2)", row)
    const titles = async (topic: string) => {
      const where = clauses({ category: "x-none", topic }).filter((call) => call.startsWith("or:")).map((call) =>
        `(${call.slice(3).split(",").map((part) => {
          const [, column, operator, value] = part.match(/^(\w+)\.(not\.ilike|ilike)\.(.+)$/)!
          return `${column} ${operator.replace(".", " ")} '${value}'`
        }).join(" or ")})`).join(" and ")
      return (await db.query<{ title: string }>(`select title from l where ${where}`)).rows.map((row) => row.title)
    }
    expect(await titles("dresses")).toEqual(["საღამოს კაბა", "Self portrait dress", "Zara-ს ჯინსის კაბა"])
    expect(await titles("jackets")).toEqual(["Джинсовая куртка"])
    expect(await titles("trousers")).toEqual(["კლასიკური შარვალი"])
    expect(await titles("jeans")).toEqual(["ზარას შავი ჯინსი", "ჯინსის შარვალი"])
    expect(await titles("zara")).toEqual(["Zara-ს ჯინსის კაბა", "ზარას შავი ჯინსი", "პალტო"])
    expect(await titles("boots")).toEqual(["ნატურალური ტყავის კაზაჩოკები"])
    await db.close()
  }, 30_000)

  it("keeps the section filter for clothing and replaces footwear keywords", () => {
    expect(clauses({ category: "women", topic: "dresses" }).some((call) => call.includes("gender.eq.women"))).toBe(true)
    expect(clauses({ category: "footwear", topic: "boots" })).toEqual([expect.stringContaining("title.ilike.%კაზაჩოკ%")])
    expect(clauses({ category: "footwear" })).toEqual([expect.stringContaining("description.ilike")])
  })

  it("accepts a topic only inside its own section", () => {
    expect(resolveCatalogState({ category: "women", topic: "dresses" }).currentPath).toBe("/catalog/women/dresses")
    expect(resolveCatalogState({ category: "men", topic: "dresses" }).filters.topic).toBe("")
    expect(resolveCatalogState({ category: "women", topic: "%,id.gt.0" }).filters.topic).toBe("")
  })

  it("keeps filters, sort and pages on the clean path", () => {
    expect(buildCatalogUrl(new URLSearchParams("category=women&topic=dresses&size=M&page=2"))).toBe("/catalog/women/dresses?size=M&page=2")
    expect(getCatalogRedirectPath("/catalog", new URLSearchParams("category=women&topic=dresses&size=M"))).toBe("/catalog/women/dresses?size=M")
    // Choosing another type or section leaves the topic page.
    expect(buildCatalogUrl(new URLSearchParams("category=women&topic=dresses&item_type=jeans"))).toBe("/catalog/women?item_type=jeans")
    expect(buildCatalogUrl(new URLSearchParams("category=men&topic=dresses"))).toBe("/catalog/men")
  })

  it("opens new pages at 8 listings and keeps reviewed ones down to 4", () => {
    const limits = Object.fromEntries(NEW_CATALOG_LANDINGS.filter((item) => item.subcategory?.filterKey === "topic").map((item) => [item.key, minIndexableListings(item)]))
    expect(limits).toEqual({ "women/dresses": 4, "women/jackets": 4, "women/trousers": 4, "women/jeans": 8, "women/zara": 4, "footwear/boots": 4 })
    expect(minIndexableListings(NEW_CATALOG_LANDINGS.find((item) => item.key === "perfume/women")!)).toBe(8)
  })

  it("noindexes filtered variants and points them to the clean page", () => {
    const meta = buildCatalogMetadata({ category: "women", topic: "zara", size: "M", [LANDING_PARAM]: "women/zara" }, { inventory: 19, minInventory: 4 })
    expect(meta.robots).toEqual({ index: false, follow: true })
    expect(meta.alternates?.canonical).toBe("https://samosell.ge/catalog/women/zara")
  })

  it("links topic pages from their section", () => {
    render(<CatalogSubcategoryNav parent="women" active={getCatalogSubcategory("women", "zara")} />)
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/catalog/women", "/catalog/women/dresses", "/catalog/women/jackets", "/catalog/women/trousers", "/catalog/women/jeans", "/catalog/women/zara",
    ])
    expect(screen.getByRole("link", { name: "Zara" })).toHaveAttribute("aria-current", "page")
  })

  it("keeps the topic when a filter is applied without repeating it as a chip", () => {
    const values = { q: "", category: "women", item_type: "", topic: "dresses", brand: "", size: "", color: "", city: "", condition: "", gender: "", vip: "", sort: "latest", min_price: "", max_price: "" }
    const { container } = render(<CatalogLandingFilters categories={[]} sizes={[]} colors={[]} cities={[]} values={values} />)
    expect(container.querySelector('input[name="topic"]')).toHaveValue("dresses")
    // The section links above already show and clear the topic.
    expect(screen.queryByRole("link", { name: /კაბები/ })).toBeNull()
    expect(readFileSync("components/listings/MobileFiltersDrawer.tsx", "utf8")).toContain('name="topic"')
  })
})
