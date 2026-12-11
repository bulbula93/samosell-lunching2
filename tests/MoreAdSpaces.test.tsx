import { readFileSync } from "node:fs"
import { join } from "node:path"
import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import CatalogResultsGrid, { MID_SLOT_AFTER } from "@/components/listings/CatalogResultsGrid"
import { AD_PLACEMENT_KEYS, isAdPagePathAllowed } from "@/lib/ads"
import { AD_PLACEMENT_LABELS } from "@/lib/admin-ads"
import { makeListing } from "@/tests/fixtures"

const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8")
const list = (n: number) => Array.from({ length: n }, (_, i) => makeListing({ id: `l-${i}`, slug: `l-${i}`, title: `ნივთი ${i}` }))

describe("new ad spaces", () => {
  it("new placements exist, are labelled and only track on their own page", () => {
    for (const key of ["home_mid_left", "catalog_feed_left", "stores_top_left"] as const) {
      expect(AD_PLACEMENT_KEYS).toContain(key)
      expect(AD_PLACEMENT_LABELS[key]).toBeTruthy()
    }
    expect(isAdPagePathAllowed("home_mid_left", "/")).toBe(true)
    expect(isAdPagePathAllowed("home_mid_left", "/catalog")).toBe(false)
    expect(isAdPagePathAllowed("catalog_feed_right", "/catalog?sort=latest")).toBe(true)
    expect(isAdPagePathAllowed("stores_top_left", "/stores")).toBe(true)
    expect(isAdPagePathAllowed("stores_top_left", "/")).toBe(false)
  })

  it("catalog grid puts the mid slot after 12 cards, keeping order and positions", () => {
    const { container } = render(<CatalogResultsGrid listings={list(20)} currentPath="/catalog" favoriteIds={[]} midSlot={<aside data-testid="mid" />} />)
    const nodes = Array.from(container.querySelectorAll("[data-catalog-position], [data-testid=mid]"))
    expect(nodes[MID_SLOT_AFTER].getAttribute("data-testid")).toBe("mid")
    expect(nodes[MID_SLOT_AFTER + 1].getAttribute("data-catalog-position")).toBe(String(MID_SLOT_AFTER + 1))
    expect(container.querySelectorAll("[data-catalog-position]")).toHaveLength(20)
  })

  it("no mid slot when 12 or fewer cards", () => {
    const { queryByTestId } = render(<CatalogResultsGrid listings={list(12)} currentPath="/catalog" favoriteIds={[]} midSlot={<aside data-testid="mid" />} />)
    expect(queryByTestId("mid")).toBeNull()
  })

  it("pages render the new slots", () => {
    expect(read("components", "home", "HomePageContent.tsx")).toContain('"home_mid_left","home_mid_right"')
    expect(read("app", "catalog", "catalog-view.tsx")).toContain('"catalog_feed_left", "catalog_feed_right"')
    expect(read("app", "stores", "page.tsx")).toContain('"stores_top_left", "stores_top_right"')
  })
})

describe("single sold slot layout", () => {
  it("a lone sold slot uses the wide banner (bigger image column)", () => {
    const row = read("components", "ads", "AdSlotRow.tsx")
    expect(row).toContain('variant={sold.length === 1 ? "wide" : "compact"}')
  })
})
