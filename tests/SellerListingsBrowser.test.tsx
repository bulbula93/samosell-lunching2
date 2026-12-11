import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import SellerListingsBrowser, { type SellerListingMeta } from "@/components/sellers/SellerListingsBrowser"

const items: SellerListingMeta[] = [
  { id: "a", size: "M", price: 40, publishedAt: "2026-12-01T00:00:00Z" },
  { id: "b", size: "S", price: 10, publishedAt: "2026-12-05T00:00:00Z" },
  { id: "c", size: "M", price: 90, publishedAt: "2026-12-03T00:00:00Z" },
  { id: "d", size: null, price: 0, publishedAt: "2026-12-04T00:00:00Z" },
]
const cards = items.map((item) => <article key={item.id} data-testid="card">{item.id}</article>)
const order = () => screen.getAllByTestId("card").map((node) => node.textContent)

describe("seller listings size filter and sort", () => {
  it("shows newest first by default and offers only the sizes the seller has", () => {
    render(<SellerListingsBrowser items={items} cards={cards} totalCount={4} />)
    expect(order()).toEqual(["b", "d", "c", "a"])
    const group = screen.getByRole("group", { name: "ზომით ფილტრი" })
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["ყველა ზომა", "ზომა S", "ზომა M"])
  })

  it("filters by size and shows how many match", async () => {
    const user = userEvent.setup()
    render(<SellerListingsBrowser items={items} cards={cards} totalCount={4} />)
    await user.click(screen.getByRole("button", { name: "ზომა M" }))
    expect(order()).toEqual(["c", "a"])
    expect(screen.getByText("2 / 4")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "ყველა ზომა" }))
    expect(order()).toHaveLength(4)
  })

  it("sorts by price both ways", async () => {
    const user = userEvent.setup()
    render(<SellerListingsBrowser items={items} cards={cards} totalCount={4} />)
    await user.selectOptions(screen.getByLabelText("დალაგება"), "price_asc")
    expect(order()).toEqual(["d", "b", "a", "c"])
    await user.selectOptions(screen.getByLabelText("დალაგება"), "price_desc")
    expect(order()).toEqual(["c", "a", "b", "d"])
  })

  it("hides the controls for a seller with only a few listings", () => {
    render(<SellerListingsBrowser items={items.slice(0, 2)} cards={cards.slice(0, 2)} totalCount={2} />)
    expect(screen.queryByLabelText("დალაგება")).not.toBeInTheDocument()
    expect(order()).toEqual(["b", "a"])
  })
})
