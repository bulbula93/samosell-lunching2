import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import MarketplaceProductCard from "@/components/listings/MarketplaceProductCard"
import { ka } from "@/lib/i18n/ka"
import { makeListing } from "@/tests/fixtures"

describe("MarketplaceProductCard", () => {
  it("labels a store without a logo inside its profile link", () => {
    render(<MarketplaceProductCard homeGrid item={makeListing({ seller_type: "store", seller_store_logo_url: null })} />)
    const link = screen.getByRole("link", { name: "ნინო — მაღაზიის გვერდი" })
    expect(link).toHaveAttribute("href", "/seller/nino")
    expect(link).toHaveTextContent("მაღაზია")
  })

  it("does not label an individual seller with a logo as a store", () => {
    render(<MarketplaceProductCard item={makeListing({ seller_type: "individual", seller_store_logo_url: "/logo.png" })} />)
    expect(screen.queryByText("მაღაზია")).toBeNull()
  })

  it("keeps the verified seller profile link without displaying the badge", () => {
    render(<MarketplaceProductCard item={makeListing({ seller_is_verified: true })} />)
    expect(screen.getByText("ნინო").closest("a")).toHaveAttribute("href", "/seller/nino")
    expect(screen.queryByTitle("დადასტურებული გამყიდველი")).toBeNull()
  })

  it("renders real listing fields, GEL price, fallback image, and favorite action", () => {
    render(<MarketplaceProductCard item={makeListing()} />)

    expect(screen.getByRole("heading", { name: /თეთრეულის ვინტაჟური ქურთუკი/ })).toBeInTheDocument()
    expect(screen.getByText("120 ₾")).toBeInTheDocument()
    expect(screen.getByText("თბილისი")).toBeInTheDocument()
    expect(screen.getByText(ka.product.imageUnavailable)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "რჩეულებში დამატება" })).toBeInTheDocument()
    for (const link of screen.getAllByRole("link", { name: /თეთრეულის ვინტაჟური ქურთუკი/ })) {
      expect(link).toHaveAttribute("href", "/listing/linen-jacket")
    }
  })

  it("keeps price, brand, size and favorites available on the home grid", () => {
    render(<MarketplaceProductCard homeGrid currentPath="/" item={makeListing({ brand_name: "Samo", size_label: "M" })} />)
    expect(screen.getByText("Samo · ზომა M")).toBeInTheDocument()
    expect(screen.getByText("120 ₾")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "რჩეულებში დამატება" })).toBeInTheDocument()
  })

  it.each<[string, string]>([
    ["reserved", ka.product.reserved],
    ["sold", ka.product.sold],
  ])("renders %s state and removes the unavailable favorite action", (status, label) => {
    render(<MarketplaceProductCard item={makeListing({ status })} />)

    expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /რჩეულ/ })).not.toBeInTheDocument()
  })

  it("uses the safe fallback for an untrusted remote image", () => {
    render(
      <MarketplaceProductCard
        item={makeListing({ cover_image_url: "https://untrusted.example/listing.jpg" })}
      />,
    )

    expect(screen.getByText(ka.product.imageUnavailable)).toBeInTheDocument()
    expect(screen.queryByRole("img")).not.toBeInTheDocument()
  })

  it("shows the size on the card when the listing has one", () => {
    render(<MarketplaceProductCard item={makeListing({ size_label: "M" })} />)
    expect(screen.getByText("ზომა M")).toBeInTheDocument()
  })

  it("omits the size chip when the listing has no size", () => {
    const { container } = render(<MarketplaceProductCard item={makeListing({ size_label: null })} />)
    expect(container.querySelector("[data-card-size]")).toBeNull()
  })
})
