import { describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }))

const { isAffordableClothing, AFFORDABLE_MAX_PRICE } = await import("@/lib/home-page")

const base = { price: 40, sale_type: "sale", category_slug: "women", category_name: "კაბა", title: "ზაფხულის კაბა", cover_image_url: "https://x/a.jpg" }

describe("ხელმისაწვდომი არჩევანი", () => {
  it("keeps clothing under 100 GEL with a photo", () => {
    expect(AFFORDABLE_MAX_PRICE).toBe(100)
    expect(isAffordableClothing(base)).toBe(true)
    expect(isAffordableClothing({ ...base, price: 99.9, category_slug: "vintage" })).toBe(true)
    expect(isAffordableClothing({ ...base, category_slug: null })).toBe(true)
  })

  it.each([
    ["exactly 100 GEL", { price: 100 }],
    ["over 100 GEL", { price: 250 }],
    ["no price", { price: null }],
    ["free / giveaway price", { price: 0 }],
    ["a giveaway", { sale_type: "gift" }],
    ["no photo", { cover_image_url: null }],
    ["accessories", { category_slug: "accessories" }],
    ["perfume", { category_slug: "perfume" }],
    ["footwear by type", { category_name: "ფეხსაცმელი", title: "Nike" }],
    ["sneakers by title", { title: "თეთრი კედი" }],
    ["a bag", { category_name: "ჩანთა", title: "ტყავის" }],
  ])("leaves out %s", (_label, change) => {
    expect(isAffordableClothing({ ...base, ...change })).toBe(false)
  })
})
