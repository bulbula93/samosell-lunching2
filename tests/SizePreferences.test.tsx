import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { saveSizePreferencesAction } from "@/app/dashboard/profile/size-actions"
import SizePreferencesCard from "@/components/dashboard/SizePreferencesCard"
import { getCatalogSizeLabels } from "@/lib/marketplace-options"
import { matchesSizePreference, normalizeSizePreferences, sizePreferenceOptions } from "@/lib/size-preferences"

vi.mock("@/app/dashboard/profile/size-actions", () => ({ saveSizePreferencesAction: vi.fn() }))

function rows(group_name: string, ...labels: string[]) {
  return labels.map((label) => ({ group_name, label }))
}

describe("My sizes", () => {
  it("orders clothing across legacy groups, independently of incoming order and duplicate rows", () => {
    const sizes = [
      ...rows("women", "XS", "M", " S ", "L"),
      ...rows("men", "S", "XL", "M"),
      ...rows("clothing", "3XL", "XXL", "XXS", "M", "4XL", "10XL", ""),
      ...rows("universal", "One Size"),
    ]
    const snapshot = structuredClone(sizes)
    for (const input of [sizes, [...sizes].reverse()]) {
      const groups = sizePreferenceOptions(input)
      expect(groups).toHaveLength(1)
      expect(groups[0].options.map((o) => o.label)).toEqual([
        "XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL", "10XL",
      ])
    }
    expect(sizes).toEqual(snapshot)
  })

  it("sorts numbers and waist sizes naturally and deduplicates within each group only", () => {
    const groups = sizePreferenceOptions([
      ...rows("kids_shoes", "35", "34", "20", "35"),
      ...rows("kids", "104", "98", "56", "164", " 98 "),
      ...rows("shoes", "41", "35", "34", "35"),
      ...rows("bottoms", "W30", "W9", "W24", "W100"),
    ])
    expect(groups.map((g) => g.options.map((o) => o.value))).toEqual([
      ["bottoms:W9", "bottoms:W24", "bottoms:W30", "bottoms:W100"],
      ["shoes:34", "shoes:35", "shoes:41"],
      ["kids:56", "kids:98", "kids:104", "kids:164"],
      ["kids_shoes:20", "kids_shoes:34", "kids_shoes:35"],
    ])
  })

  it("keeps an unavailable saved size and toggles only the chosen 35", async () => {
    const user = userEvent.setup()
    vi.mocked(saveSizePreferencesAction).mockResolvedValue({ ok: true, message: "შენახულია" })
    const saved = normalizeSizePreferences(["kids_shoes:35", "clothing:4XL", "shoes:35", "shoes:35"])
    const groups = sizePreferenceOptions([
      ...rows("shoes", "35", "35"),
      ...rows("kids_shoes", "35"),
      ...rows("women", "M"),
    ], saved)
    const { container } = render(<SizePreferencesCard groups={groups} initialSizes={saved} />)
    container.querySelector("details")!.open = true
    const adult = within(screen.getByRole("group", { name: "ფეხსაცმელი" }))
    const child = within(screen.getByRole("group", { name: "საბავშვო ფეხსაცმელი" }))
    expect(screen.getByRole("button", { name: "4XL", pressed: true })).toBeEnabled()
    await user.click(adult.getByRole("button", { name: "35", pressed: true }))
    expect(child.getByRole("button", { name: "35", pressed: true })).toBeEnabled()
    await user.click(screen.getByRole("button", { name: "M" }))
    await user.click(screen.getByRole("button", { name: "ზომების შენახვა" }))
    expect(saveSizePreferencesAction).toHaveBeenCalledWith(["kids_shoes:35", "clothing:4XL", "clothing:M"])
    expect(saved).toEqual(["kids_shoes:35", "clothing:4XL", "shoes:35"])
  })

  it("keeps all 20 saved choices visible when the lookup is empty", () => {
    const saved = Array.from({ length: 20 }, (_, i) => "bottoms:W" + (43 - i))
    const groups = sizePreferenceOptions([], saved)
    expect(groups[0].options.map((option) => option.value)).toEqual([...saved].reverse())
    expect(normalizeSizePreferences([...saved, "clothing:M"])).toEqual(saved)
  })

  it("keeps the current catalog size in order and shows one option for overlapping clothing groups", () => {
    const sizes = [...rows("men", "S", "M"), ...rows("women", "M", "XS")]
    expect(getCatalogSizeLabels(sizes, "", "", "XXS")).toEqual(["XXS", "XS", "S", "M"])
    expect(getCatalogSizeLabels(sizes, "", "", "M")).toEqual(["XS", "S", "M"])
  })

  it.each(["34", "35"])("distinguishes adult and child recommendations for %s", (size_label) => {
    const adult = ["shoes:" + size_label]
    const child = ["kids_shoes:" + size_label]
    const kidsListing = { size_label, category_slug: "kids", gender: "unisex" }
    const adultListing = { size_label, category_slug: "footwear", gender: "women" }
    expect(matchesSizePreference(kidsListing, adult)).toBeNull()
    expect(matchesSizePreference(kidsListing, child)).toBe(true)
    expect(matchesSizePreference(adultListing, child)).toBeNull()
    expect(matchesSizePreference(adultListing, adult)).toBe(true)
  })
})
