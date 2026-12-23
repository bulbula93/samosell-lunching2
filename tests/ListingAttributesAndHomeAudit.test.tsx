import { readFileSync } from "node:fs"
import { join } from "node:path"
import React, { useState } from "react"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import BrandCombobox from "@/components/dashboard/BrandCombobox"
import HomePageContent from "@/components/home/HomePageContent"
import HomePromoBanner from "@/components/home/HomePromoBanner"
import ListingOverviewCard from "@/components/listings/ListingOverviewCard"
import { applyCatalogFilters } from "@/lib/catalog-page"
import { latestWithoutVisibleVip } from "@/lib/home-sections"
import type { HomePageData } from "@/lib/home-page"
import { validateListingInput, type ListingFormInput } from "@/lib/listing-form"
import {
  GEORGIA_CITIES,
  LISTING_COLORS,
  findFacetGroup,
  groupFacetValues,
  listingNeedsSizeField,
  sizeGroupAllowedForListing,
} from "@/lib/marketplace-options"
import { looksLikeNonBrandText, standardBrandName } from "@/lib/popular-brands"
import { makeListing } from "@/tests/fixtures"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("@/components/chat/StartChatButton", () => ({
  default: ({ label }: { label: string }) => React.createElement("button", { type: "submit" }, label),
}))

const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8")

function formInput(overrides: Partial<ListingFormInput> = {}): ListingFormInput {
  return {
    title: "კლასიკური შავი შარვალი",
    description: "კარგ მდგომარეობაშია, ორჯერ მეცვა.",
    price: "40",
    categoryId: 1,
    brandId: "",
    customBrand: "",
    sizeId: "",
    condition: "good",
    saleType: "sell",
    gender: "women",
    color: "",
    material: "",
    city: "თბილისი",
    sellerPhone: "+995555123456",
    publishNow: true,
    ...overrides,
  }
}

/** Records PostgREST builder calls without a database. */
function recorder() {
  const calls: Array<[string, string, unknown]> = []
  const query = {
    or: (filter: string) => { calls.push(["or", "", filter]); return query },
    eq: (column: string, value: unknown) => { calls.push(["eq", column, value]); return query },
    in: (column: string, values: unknown) => { calls.push(["in", column, values]); return query },
    gte: (column: string, value: unknown) => { calls.push(["gte", column, value]); return query },
    lte: (column: string, value: unknown) => { calls.push(["lte", column, value]); return query },
  }
  return { query, calls }
}

describe("#1 listing data: one source for forms, validation and filters", () => {
  it("rejects a new free-text colour/city but keeps an old listing's unchanged values", () => {
    const fresh = validateListingInput(formInput({ color: "მუქი სერი, ყვითელი შუშით", city: "მარნეული და თბილისი" }))
    expect(fresh.ok).toBe(false)
    if (!fresh.ok) {
      expect(fresh.fieldErrors.color).toBeTruthy()
      expect(fresh.fieldErrors.city).toBeTruthy()
    }

    const legacyEdit = validateListingInput(
      formInput({ color: "მუქი სერი, ყვითელი შუშით", city: "მარნეული და თბილისი" }),
      { color: "მუქი სერი, ყვითელი შუშით", city: "მარნეული და თბილისი" },
    )
    expect(legacyEdit.ok).toBe(true)

    const standard = validateListingInput(formInput({ color: " შავი ", city: "ბათუმი" }))
    expect(standard.ok).toBe(true)
    if (standard.ok) expect(standard.data.color).toBe("შავი")
    expect(LISTING_COLORS).toContain("შავი")
    expect(GEORGIA_CITIES).toContain("ბათუმი")
  })

  it("brand must be standard: curated names pass, size text is recognised as not-a-brand", () => {
    expect(standardBrandName("zara.")).toBe("Zara")
    expect(standardBrandName("BISENZIO SIZE: M / L")).toBeNull()
    expect(looksLikeNonBrandText("BISENZIO SIZE: M / L")).toBe(true)
    expect(looksLikeNonBrandText("Massimo Dutti")).toBe(false)
    const actions = read("app", "dashboard", "listings", "form-actions.ts")
    expect(actions).toContain("if (!curatedName) throw new NonStandardBrandError()")
  })

  it("brand picker does not turn free text into a brand", () => {
    function Form() {
      const [brand, setBrand] = useState({ brandId: "", customBrand: "" })
      return (
        <>
          <BrandCombobox
            id="brand"
            brands={[{ id: "zara-id", name: "Zara" }, { id: "bad-id", name: "BISENZIO SIZE: M / L" }]}
            {...brand}
            onChange={setBrand}
          />
          <output>{JSON.stringify(brand)}</output>
        </>
      )
    }
    render(<Form />)
    const input = screen.getByRole("combobox", { name: /ბრენდი/ })
    expect(document.querySelector('option[value="BISENZIO SIZE: M / L"]')).toBeNull()
    fireEvent.change(input, { target: { value: "BISENZIO SIZE: M / L" } })
    expect(document.getElementById("brand-error")).toHaveTextContent("აირჩიე ბრენდი სიიდან")
    fireEvent.blur(input)
    expect(screen.getByRole("status")).toHaveTextContent('"brandId":"","customBrand":""')
    fireEvent.change(input, { target: { value: "zara" } })
    expect(screen.getByRole("status")).toHaveTextContent('"brandId":"zara-id"')
  })

  it("size follows the category and is not forced where it is meaningless", () => {
    expect(listingNeedsSizeField("bags", "women")).toBe(false)
    expect(listingNeedsSizeField("accessories", "men")).toBe(false)
    expect(listingNeedsSizeField("women", "women")).toBe(true)
    expect(sizeGroupAllowedForListing("shoes", "footwear", "women")).toBe(true)
    expect(sizeGroupAllowedForListing("clothing", "footwear", "women")).toBe(false)
    expect(sizeGroupAllowedForListing("kids_shoes", "footwear", "kids")).toBe(true)
    expect(sizeGroupAllowedForListing("women", "women", "women")).toBe(true)
    expect(sizeGroupAllowedForListing("perfume", "women", "women")).toBe(false)
    expect(sizeGroupAllowedForListing("perfume", "perfume", "unisex")).toBe(true)
  })

  it("an old listing is still found by the colour filter after duplicates are merged", () => {
    const groups = groupFacetValues(["Navy Blue", "navy  blue", "შავი", "შავი"], LISTING_COLORS)
    expect(groups.map((group) => group.label)).toEqual(["Navy Blue", "შავი"])

    // Old URL with a different spelling still resolves to the merged option…
    const group = findFacetGroup(groups, "NAVY BLUE")
    expect(group?.variants).toEqual(["Navy Blue", "navy  blue"])

    // …and the query matches every stored spelling.
    const { query, calls } = recorder()
    applyCatalogFilters(query, { color: "NAVY BLUE" }, { color: group?.variants })
    expect(calls).toContainEqual(["in", "color", ["NAVY BLUE", "Navy Blue", "navy  blue"]])

    // A single spelling keeps the original exact filter (URL compatibility).
    const exact = recorder()
    applyCatalogFilters(exact.query, { color: "შავი", city: "თბილისი" })
    expect(exact.calls).toContainEqual(["eq", "color", "შავი"])
    expect(exact.calls).toContainEqual(["eq", "city", "თბილისი"])
  })
})

describe("#1 listing page: structured size next to the price", () => {
  const baseProps = {
    sellerProfile: null,
    sellerLabel: "ნინო",
    sellerAvatarSrc: null,
    sellerActiveListingsCount: 1,
    isOwner: false,
    isAuthenticated: false,
    canChat: false,
    isFavorited: false,
    chatError: "",
    favoriteError: "",
    reportFlash: "",
    isBlocked: false,
    isBlockedBySeller: false,
    sellerSuspended: false,
    shareUrl: "https://samosell.ge/listing/x",
  }

  it("shows the size in the top facts block together with condition and city", () => {
    render(<ListingOverviewCard {...baseProps} listing={makeListing({ size_label: "M", city: "თბილისი" })} />)
    const header = screen.getByRole("heading", { level: 1 }).closest("header")!
    const facts = within(header).getByRole("list", { name: "მთავარი ინფორმაცია" })
    expect(within(facts).getByText(/ზომა: M/)).toBeInTheDocument()
    expect(within(facts).getByText(/თბილისი/)).toBeInTheDocument()
  })

  it("does not break when a listing has no size", () => {
    render(<ListingOverviewCard {...baseProps} listing={makeListing({ size_label: null })} />)
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument()
    expect(screen.queryByText(/ზომა:/)).toBeNull()
  })
})

describe("#3 homepage", () => {
  it("a VIP listing shown in the VIP block is not repeated in latest; the gap is refilled", () => {
    const vip = makeListing({ id: "vip-1", is_vip: true })
    const pool = [vip, ...Array.from({ length: 12 }, (_, i) => makeListing({ id: `n-${i}` }))]
    const latest = latestWithoutVisibleVip(pool, [vip])
    expect(latest.map((item) => item.id)).not.toContain("vip-1")
    expect(latest).toHaveLength(10)
    expect(latest[0].id).toBe("n-0")
    expect(latest[9].id).toBe("n-9")
  })

  it("an active paid banner is still rendered", () => {
    const banner = makeListing({ id: "b-1", slug: "paid-banner", title: "ფასიანი ბანერი", is_home_banner: true, home_banner_until: "2099-01-01T00:00:00Z" } as never)
    render(<HomePromoBanner bannerItems={[banner]} />)
    expect(screen.getByRole("link", { name: /ფასიანი ბანერი/ })).toHaveAttribute("href", "/listing/paid-banner")
  })

  it("the seller offer is gone from the homepage and lives in the seller panel", () => {
    const data: HomePageData = {
      user: null, heroItems: [], vipItems: [], bannerItems: [], latestItems: [makeListing()],
      popularItems: [], affordableItems: [], vintageItems: [], popularBrands: [], favoriteIds: [], activeCount: 1,
    }
    render(<HomePageContent data={data} />)
    expect(screen.queryByText("გამოაჩინე განცხადება დიდ სარეკლამო სივრცეში")).toBeNull()
    expect(screen.getByRole("link", { name: "იყიდე" })).toHaveAttribute("href", "/catalog")
    expect(screen.getByRole("link", { name: "დაამატე ნივთი" })).toHaveAttribute("href", "/login?next=%2Fdashboard%2Flistings%2Fnew")

    expect(read("components", "dashboard", "HomeBannerOfferCard.tsx")).toContain("გამოაჩინე განცხადება დიდ სარეკლამო სივრცეში")
    expect(read("app", "dashboard", "listings", "page.tsx")).toContain("<HomeBannerOfferCard />")
  })
})
