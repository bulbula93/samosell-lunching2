import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/app/dashboard/listings/price-hint-action", () => ({ getPriceHintAction: vi.fn() }))
vi.mock("@/app/dashboard/profile/size-actions", () => ({ saveSizePreferencesAction: vi.fn() }))
import { getPriceHintAction } from "@/app/dashboard/listings/price-hint-action"
import { saveSizePreferencesAction } from "@/app/dashboard/profile/size-actions"
import MeasurementFields from "@/components/dashboard/MeasurementFields"
import PriceHint from "@/components/dashboard/PriceHint"
import SizePreferencesCard from "@/components/dashboard/SizePreferencesCard"
import { measurementFieldsFor, measurementRows, parseMeasurementInput, relevantMeasurements } from "@/lib/listing-measurements"
import { buildPriceHint, detectItemType } from "@/lib/price-hint"
import { matchesSizePreference, normalizeSizePreferences, sizePreferenceHref, sizePreferenceOptions } from "@/lib/size-preferences"

describe("measurements", () => {
  it("asks only for what fits the category", () => {
    expect(measurementFieldsFor("women", "women").map((f) => f.key)).not.toContain("insole")
    expect(measurementFieldsFor("footwear", "women").map((f) => f.key)).toEqual(["insole"])
    for (const slug of ["bags", "perfume", "accessories", ""]) expect(measurementFieldsFor(slug, "women")).toEqual([])
    expect(relevantMeasurements({ chest: "50", insole: "24" }, "footwear", "women")).toEqual({ insole: "24" })
  })
  it("parses decimals and reports bad values by name", () => {
    expect(parseMeasurementInput({ chest: " 52,5 ", waist: "" })).toEqual({ measurements: { chest: 52.5 } })
    expect(parseMeasurementInput(undefined)).toEqual({ measurements: null })
    for (const bad of ["0", "301", "-4", "abc", "52.55"]) expect(parseMeasurementInput({ chest: bad }).error).toContain("მკერდი")
    expect(measurementRows({ length: 68.5, chest: 52, junk: "<b>" })).toEqual([
      { key: "chest", label: "მკერდი", value: "52 სმ" }, { key: "length", label: "სიგრძე", value: "68,5 სმ" }])
    expect(measurementRows("x")).toEqual([])
  })
  it("renders labelled inputs", async () => {
    const onChange = vi.fn()
    render(<MeasurementFields idPrefix="f" categorySlug="women" gender="women" value={{}} onChange={onChange} error="x" />)
    await userEvent.type(screen.getByLabelText("მკერდი"), "5")
    expect(onChange).toHaveBeenCalledWith({ chest: "5" })
  })
})

describe("size preferences", () => {
  it("separates adult and children's shoes with the same number", () => {
    const mine = ["shoes:35", "clothing:M"]
    expect(matchesSizePreference({ size_label: "35", gender: "women" }, mine)).toBe(true)
    expect(matchesSizePreference({ size_label: "35", gender: "kids" }, mine)).toBeNull()
    expect(matchesSizePreference({ size_label: "L", gender: "men" }, mine)).toBe(false)
    expect(matchesSizePreference({ size_label: "One Size" }, mine)).toBeNull()
    expect(matchesSizePreference({ size_label: null }, mine)).toBeNull()
    expect(matchesSizePreference({ size_label: "100 ml" }, mine)).toBeNull()
  })
  it("drops unknown values and links to the existing catalog filter", () => {
    expect(normalizeSizePreferences(["shoes:38", "shoes:38", "x", 5, "perfume:50"])).toEqual(["shoes:38"])
    expect(sizePreferenceHref("kids_shoes:30")).toBe("/catalog?size=30&gender=kids")
  })
  it("orders sizes from small to large", () => {
    const groups = sizePreferenceOptions(["XS", "S", "3XL", "XXS", "M"].map((label) => ({ label, group_name: "clothing" })).concat(["40", "36"].map((label) => ({ label, group_name: "shoes" }))))
    expect(groups.map((group) => group.options.map((option) => option.label))).toEqual([["XXS", "XS", "S", "M", "3XL"], ["36", "40"]])
  })
  it("saves the toggled sizes", async () => {
    vi.mocked(saveSizePreferencesAction).mockResolvedValue({ ok: true, message: "ზომები შენახულია." })
    const groups = sizePreferenceOptions([{ label: "M", group_name: "clothing" }, { label: "M", group_name: "men" }, { label: "38", group_name: "shoes" }, { label: "50 ml", group_name: "perfume" }])
    render(<SizePreferencesCard groups={groups} initialSizes={["clothing:M"]} />)
    const details = document.querySelector("details")!
    details.open = true
    await userEvent.click(screen.getByRole("button", { name: "38" }))
    await userEvent.click(screen.getByRole("button", { name: "M" }))
    await userEvent.click(screen.getByRole("button", { name: "ზომების შენახვა" }))
    expect(saveSizePreferencesAction).toHaveBeenCalledWith(["shoes:38"])
    expect(await screen.findByText("ზომები შენახულია.")).toBeInTheDocument()
  })
})

describe("price hint", () => {
  it.each([["zara-ს ტყავის ქურთუკი", "jackets"], ["შორტ-კაბა", "dresses"], ["Zara-ს ჯინსის კაბა", "dresses"], ["ზარას შავი ჯინსი", "jeans"],
    ["Dr.Martens Boots", "footwear"], ["Nike T-shirt", "tshirts"], ["Massimo Dutti", null], ["", null]])("reads %s as %s", (title, type) => {
    expect(detectItemType(title)).toBe(type)
  })
  const rows = (titles: string, prices: number[], condition = "good", brand_name: string | null = null) =>
    prices.map((price) => ({ title: titles, price, condition, brand_name }))

  it("prefers brand, then condition, then type, and stays silent on a thin sample", () => {
    const input = { title: "შავი კაბა", categorySlug: "women", condition: "new", brandName: "Zara" }
    const pool = [...rows("კაბა", [10, 20, 30, 40, 50]), ...rows("კაბა", [100, 110, 120, 130, 140], "new"), ...rows("ქურთუკი", [900, 900, 900, 900, 900], "new")]
    expect(buildPriceHint(input, pool)).toMatchObject({ count: 5, low: 110, median: 120, high: 130, basis: expect.stringContaining("იგივე მდგომარეობა") })
    expect(buildPriceHint(input, [...pool, ...rows("კაბა", [60, 60, 60, 60, 60], "good", "ZARA")])).toMatchObject({ median: 60, basis: expect.stringContaining("Zara") })
    expect(buildPriceHint({ ...input, condition: "fair" }, pool)).toMatchObject({ count: 10 })
    expect(buildPriceHint(input, rows("კაბა", [1, 2, 3, 4]))).toBeNull()
    expect(buildPriceHint({ ...input, title: "Asos" }, pool)).toBeNull()
  })
  it("says these are asking prices and fills the price on request", async () => {
    vi.mocked(getPriceHintAction).mockResolvedValue({ count: 7, low: 30, median: 50, high: 90, basis: "კაბები" })
    const onPick = vi.fn()
    render(<PriceHint title="კაბა" categorySlug="women" condition="new" onPick={onPick} />)
    expect(await screen.findByText(/არა გაყიდვის ფასი/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /შუა ფასი/ }))
    expect(onPick).toHaveBeenCalledWith("50")
  })
})
