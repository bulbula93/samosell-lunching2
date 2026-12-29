import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import MarketplaceCategories from "@/components/layout/MarketplaceCategories"
import HomePageContent from "@/components/home/HomePageContent"
import SiteFooter from "@/components/layout/SiteFooter"
import { ka } from "@/lib/i18n/ka"
import type { HomePageData } from "@/lib/home-page"
import { makeListing } from "@/tests/fixtures"

function makeHomeData(): HomePageData {
  const paidUntil = "2099-01-01T00:00:00Z"
  const listing = makeListing({ cover_image_url: "/listing.jpg" })
  const vipListing = makeListing({ id: "vip-rail-1", title: "VIP ნივთი", cover_image_url: "/vip.jpg", is_vip: true, vip_until: paidUntil })
  const vipMaxListing = makeListing({
    id: "vip-max-1",
    title: "VIP MAX ნივთი",
    cover_image_url: "/vip-max.jpg",
    vip_until: paidUntil, promoted_until: paidUntil, featured_until: paidUntil,
    is_vip: true,
    is_promoted: true,
    is_featured: true,
  })

  return {
    user: null,
    heroItems: [vipMaxListing],
    vipItems: [vipListing, vipMaxListing],
    bannerItems: [],
    latestItems: [listing],
    popularItems: [],
    affordableItems: [],
    vintageItems: [],
    popularBrands: [{ name: "SAMO", count: 1 }],
    favoriteIds: [],
    activeCount: 1,
  }
}

describe("HomePageContent", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("keeps category and store destinations from the navigation data", () => {
    const items = [{ label: "ქალი", href: "/catalog/women" }, { label: "მაღაზიები", href: "/stores" }]
    render(<MarketplaceCategories items={items} />)
    for (const item of items) {
      expect(screen.getByRole("link", { name: item.label })).toHaveAttribute("href", item.href)
    }
  })

  it.each([true, false])("sets responsive hero image priority with VIP MAX present: %s", (hasVip) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2027-01-15T00:00:00+04:00"))
    const data = makeHomeData()
    if (!hasVip) data.heroItems = []
    const { container } = render(<HomePageContent data={data} />)
    const background = container.querySelector('img[src="/brand/samosell-hero-bg.jpg"]')
    expect(background).toHaveAttribute("sizes", expect.stringContaining("vw"))
    expect(background).toHaveAttribute("fetchpriority", hasVip ? "auto" : "high")
    if (hasVip) {
      const cover = container.querySelector('img[src="/vip-max.jpg"]')
      expect(cover).toHaveAttribute("loading", "eager")
      expect(cover).toHaveAttribute("fetchpriority", "high")
    }
  })

  it("uses the New Year photo in season while keeping the title and VIP listings", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-01T00:00:00+04:00"))
    const { container } = render(<HomePageContent data={makeHomeData()} />)
    expect(screen.getByText("გილოცავთ ახალ წელს!")).toBeInTheDocument()
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ka.home.title)
    expect(container.querySelector('img[src="/brand/samosell-holiday-rack.webp"]')).toBeInTheDocument()
    expect(container.querySelector('img[src="/vip-max.jpg"]')).toBeInTheDocument()
  })

  it("renders the hero, dedicated VIP rail, real product section, brands, and how-it-works content", () => {
    render(<HomePageContent data={makeHomeData()} />)

    expect(screen.getByText("ქართული მეორადი ტანსაცმლის ონლაინ პლატფორმა")).toBeInTheDocument()
    expect(screen.getByText(/ახალი და მეორადი ტანსაცმლის ქართული ონლაინ პლატფორმა/)).toHaveTextContent(
      "ახალი და მეორადი ტანსაცმლის ქართული ონლაინ პლატფორმა — 0% საკომისიო გაყიდვაზე",
    )
    expect(screen.getByText("პირდაპირი კავშირი მყიდველთან და გამყიდველთან")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "როგორ მუშაობს?" })).toHaveAttribute("href", "/sell")
    expect(screen.getByRole("heading", { level: 1, name: "იპოვე უნიკალური ახალი და მეორადი ტანსაცმელი" })).toBeInTheDocument()
    expect(screen.getByText(/0% საკომისიო გაყიდვაზე/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "დაამატე ნივთი" })).toHaveAttribute("href", "/login?next=%2Fdashboard%2Flistings%2Fnew")
    expect(screen.getByRole("heading", { name: "VIP განცხადებები" })).toBeInTheDocument()
    expect(screen.queryByText(/ჰორიზონტალურ სივრცეში/)).toBeNull()
    expect(screen.getByRole("heading", { name: ka.home.latest })).toBeInTheDocument()
    expect(screen.queryByText(/აქტიური განცხადება SAMOSELL-ზე/)).not.toBeInTheDocument()
    expect(screen.getByRole("heading", { name: ka.home.brands })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: ka.home.howItWorks })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "იყიდე" })).toHaveAttribute("href", "/catalog")
    // Audit #3: the seller-facing banner offer moved to /dashboard/listings.
    expect(screen.queryByRole("heading", { name: "გამოაჩინე განცხადება დიდ სარეკლამო სივრცეში" })).toBeNull()
  })

  it("renders only VIP MAX listings in the hero carousel and keeps neighboring VIP MAX cards visible", () => {
    const data = makeHomeData()
    data.heroItems = [
      makeListing({ id: "max-1", title: "VIP MAX კაბა", cover_image_url: "/max-1.jpg", is_vip: true, vip_until: "2099-01-01T00:00:00Z", promoted_until: "2099-01-01T00:00:00Z", featured_until: "2099-01-01T00:00:00Z", is_promoted: true, is_featured: true }),
      makeListing({ id: "max-2", title: "VIP MAX პალტო", cover_image_url: "/max-2.jpg", is_vip: true, vip_until: "2099-01-01T00:00:00Z", promoted_until: "2099-01-01T00:00:00Z", featured_until: "2099-01-01T00:00:00Z", is_promoted: true, is_featured: true }),
      makeListing({ id: "vip-only", title: "ჩვეულებრივი VIP", cover_image_url: "/vip-only.jpg", is_vip: true, is_promoted: false, is_featured: false }),
    ]

    render(<HomePageContent data={data} />)

    expect(screen.getAllByAltText("VIP MAX კაბა").length).toBeGreaterThan(0)
    expect(screen.getAllByAltText("VIP MAX პალტო").length).toBeGreaterThan(0)
    expect(screen.queryByAltText("ჩვეულებრივი VIP")).not.toBeInTheDocument()
    expect(screen.getByText("აქტიური VIP MAX განცხადება: VIP MAX კაბა")).toBeInTheDocument()
    expect(screen.getAllByRole("link", { name: "VIP MAX განცხადება: VIP MAX კაბა" })[0]).toHaveAttribute("href", "/listing/linen-jacket")

    fireEvent.click(screen.getByRole("button", { name: "შემდეგი განცხადება" }))
    expect(screen.getByText("აქტიური VIP MAX განცხადება: VIP MAX პალტო")).toBeInTheDocument()
    expect(screen.queryByAltText("ჩვეულებრივი VIP")).not.toBeInTheDocument()
  })

  it("does not fall back to popular listings when there is no VIP MAX listing", () => {
    const data = makeHomeData()
    data.heroItems = []
    data.popularItems = [
      makeListing({ id: "popular-1", title: "პოპულარული კაბა", cover_image_url: "/popular.jpg" }),
    ]

    render(<HomePageContent data={data} />)

    expect(screen.queryByText("VIP MAX სივრცე")).not.toBeInTheDocument()
    expect(screen.queryByText("აქ გამოჩნდება აქტიური VIP MAX განცხადებები დიდი ვიზუალური პრეზენტაციით.")).not.toBeInTheDocument()
    expect(screen.queryByRole("region", { name: "პოპულარული ნივთები" })).not.toBeInTheDocument()
  })

  it("rotates VIP MAX hero listings every five seconds and supports pausing", () => {
    vi.useFakeTimers()
    const data = makeHomeData()
    data.heroItems = [
      makeListing({ id: "max-1", title: "პირველი VIP MAX", cover_image_url: "/max-1.jpg", is_vip: true, vip_until: "2099-01-01T00:00:00Z", promoted_until: "2099-01-01T00:00:00Z", featured_until: "2099-01-01T00:00:00Z", is_promoted: true, is_featured: true }),
      makeListing({ id: "max-2", title: "მეორე VIP MAX", cover_image_url: "/max-2.jpg", is_vip: true, vip_until: "2099-01-01T00:00:00Z", promoted_until: "2099-01-01T00:00:00Z", featured_until: "2099-01-01T00:00:00Z", is_promoted: true, is_featured: true }),
    ]

    render(<HomePageContent data={data} />)

    expect(screen.getByText("აქტიური VIP MAX განცხადება: პირველი VIP MAX")).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(5_000))
    expect(screen.getByText("აქტიური VIP MAX განცხადება: მეორე VIP MAX")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "ავტომატური მონაცვლეობის შეჩერება" }))
    act(() => vi.advanceTimersByTime(5_000))
    expect(screen.getByText("აქტიური VIP MAX განცხადება: მეორე VIP MAX")).toBeInTheDocument()
  })

  it("hides the empty VIP MAX promotion and keeps free-selling links", () => {
    const data = makeHomeData()
    data.heroItems = []

    render(<HomePageContent data={data} />)

    expect(screen.queryByText("VIP MAX სივრცე")).not.toBeInTheDocument()
    expect(screen.queryByText("აქ გამოჩნდება აქტიური VIP MAX განცხადებები დიდი ვიზუალური პრეზენტაციით.")).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "გააქტიურე VIP MAX" })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "დაამატე ნივთი" })).toHaveAttribute("href", "/login?next=%2Fdashboard%2Flistings%2Fnew")
    expect(screen.getByRole("link", { name: "იყიდე" })).toHaveAttribute("href", "/catalog")
  })

  it("renders the compact footer description", () => {
    render(<SiteFooter />)

    const description = screen.getByText(
      "ახალი და მეორადი ტანსაცმლის პლატფორმა საქართველოში. განათავსე განცხადება უფასოდ, გაყიდე საკომისიოს გარეშე.",
    )
    expect(description).toBeInTheDocument()
  })

  it("renders the verified SamoSell social links with accessible names and safe new tabs", () => {
    render(<SiteFooter />)

    const instagram = screen.getByRole("link", { name: "Instagram — SamoSell-ის ოფიციალური პროფილი" })
    const facebook = screen.getByRole("link", { name: "Facebook — SamoSell-ის ოფიციალური გვერდი" })

    expect(instagram).toHaveAttribute("href", "https://www.instagram.com/samo.sell/")
    expect(facebook).toHaveAttribute("href", "https://www.facebook.com/samosell.ge/")
    expect(instagram).toHaveAttribute("target", "_blank")
    expect(facebook).toHaveAttribute("target", "_blank")
    expect(instagram).toHaveAttribute("rel", "noopener noreferrer")
    expect(facebook).toHaveAttribute("rel", "noopener noreferrer")
    expect(screen.queryByText(/ოფიციალური არხები გამოქვეყნდება/i)).not.toBeInTheDocument()
  })

  it.each([[4, false], [5, true]])("with %i vintage listings the section is shown: %s", (count, shown) => {
    const data = makeHomeData()
    data.vintageItems = Array.from({ length: count }, (_, index) => makeListing({ id: `v-${index}`, slug: `v-${index}` }))
    render(<HomePageContent data={data} />)
    expect(Boolean(screen.queryByRole("heading", { name: ka.home.vintage }))).toBe(shown)
  })

  it("does not invent product sections when their data source is empty", () => {
    const data = makeHomeData()
    data.vipItems = []
    data.latestItems = []
    data.popularItems = []
    data.affordableItems = []
    data.vintageItems = []
    data.popularBrands = []

    render(<HomePageContent data={data} />)

    expect(screen.queryByRole("heading", { name: "VIP განცხადებები" })).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: ka.home.latest })).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: ka.home.popular })).not.toBeInTheDocument()
    expect(screen.getByRole("heading", { name: ka.home.emptyTitle })).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: ka.home.howItWorks })).toBeInTheDocument()
  })
})
