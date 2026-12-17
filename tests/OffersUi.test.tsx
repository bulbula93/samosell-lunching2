import { readFileSync } from "node:fs"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

const actions = vi.hoisted(() => ({
  makeListingOfferAction: vi.fn(), respondFavoriteOfferAction: vi.fn(), sendFavoriteOffersAction: vi.fn(),
  createChatOfferAction: vi.fn(), createSellerChatOfferAction: vi.fn(), respondChatOfferAction: vi.fn(),
  completeChatSaleAction: vi.fn(), releaseChatReservationAction: vi.fn(), reserveChatListingAction: vi.fn(),
}))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock("@/app/dashboard/chats/commerce-actions", () => actions)
vi.mock("@/app/dashboard/chats/actions", () => ({ sendChatMessageAction: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => router }))

import ChatCommercePanel, { type ChatOfferSummary } from "@/components/chat/ChatCommercePanel"
import FavoriteOfferControl from "@/components/dashboard/FavoriteOfferControl"
import ListingOfferPanel from "@/components/listings/ListingOfferPanel"
import { normalizeOfferAmount, offerDeadlineLabel, quickOfferAmounts } from "@/lib/offers"

beforeEach(() => { vi.clearAllMocks(); window.history.replaceState(null, "", "/listing/kaba") })

describe("offer amounts", () => {
  it("normalises decimals and rejects anything that is not a positive amount", () => {
    expect(normalizeOfferAmount("80,5")).toBe(80.5)
    for (const bad of ["", "0", "-5", "abc", "0.001", null, Infinity]) expect(normalizeOfferAmount(bad)).toBeNull()
  })
  it("writes the deadline in Tbilisi time", () => {
    expect(offerDeadlineLabel("2026-12-24T21:00:00Z")).toBe("25 დეკემბრამდე")
    expect(offerDeadlineLabel("x")).toBe("")
  })
  it("suggests distinct discounts below the price", () => {
    expect(quickOfferAmounts(100).map((item) => item.amount)).toEqual([90, 85, 80])
    expect(quickOfferAmounts(0.01)).toEqual([])
  })
})

const panel = { listingId: "l1", listingSlug: "kaba", price: 100, currency: "GEL" }

describe("ListingOfferPanel", () => {
  it("sends guests to sign-in and reopens the form on return", async () => {
    const { unmount } = render(<ListingOfferPanel {...panel} isAuthenticated={false} />)
    expect(screen.getByRole("link", { name: "შესთავაზე ფასი" })).toHaveAttribute("href", `/login?next=${encodeURIComponent("/listing/kaba?offer=1")}`)
    unmount()
    window.history.replaceState(null, "", "/listing/kaba?offer=1")
    render(<ListingOfferPanel {...panel} isAuthenticated />)
    expect(await screen.findByLabelText("რამდენს სთავაზობ?")).toBeInTheDocument()
    expect(window.location.search).toBe("")
  })

  it("sends a quick amount and opens the chat", async () => {
    actions.makeListingOfferAction.mockResolvedValue({ ok: true, message: "ok", openChatId: "c1" })
    render(<ListingOfferPanel {...panel} isAuthenticated />)
    await userEvent.click(screen.getByRole("button", { name: "შესთავაზე ფასი" }))
    await userEvent.click(screen.getByRole("button", { name: /10%/ }))
    await userEvent.click(screen.getByRole("button", { name: "გაგზავნა" }))
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard/chats/c1"))
    expect(actions.makeListingOfferAction).toHaveBeenCalledWith(expect.objectContaining({ amount: 90, listingId: "l1" }))
  })

  it("blocks an amount above the price before calling the server", async () => {
    render(<ListingOfferPanel {...panel} isAuthenticated />)
    await userEvent.click(screen.getByRole("button", { name: "შესთავაზე ფასი" }))
    await userEvent.type(screen.getByLabelText("რამდენს სთავაზობ?"), "101")
    await userEvent.click(screen.getByRole("button", { name: "გაგზავნა" }))
    expect(screen.getByRole("alert")).toHaveTextContent("მაქსიმუმ")
    expect(actions.makeListingOfferAction).not.toHaveBeenCalled()
  })

  it("shows the seller's private offer and reports a failed accept", async () => {
    actions.respondFavoriteOfferAction.mockResolvedValue({ ok: false, message: "ვადა გაუვიდა" })
    render(<ListingOfferPanel {...panel} isAuthenticated favoriteOffer={{ id: "o1", amount: 80, expires_at: "2026-12-24T10:00:00Z" }} />)
    await userEvent.click(screen.getByRole("button", { name: "მიღება" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("ვადა გაუვიდა")
    expect(router.push).not.toHaveBeenCalled()
  })
})

describe("FavoriteOfferControl", () => {
  it("is hidden without interest and keeps the confirmation after sending", async () => {
    const { container, rerender } = render(<FavoriteOfferControl listingId="l1" price={100} currency="GEL" count={0} />)
    expect(container).toBeEmptyDOMElement()
    actions.sendFavoriteOffersAction.mockResolvedValue({ ok: true, message: "გაეგზავნა 2 ადამიანს." })
    rerender(<FavoriteOfferControl listingId="l1" price={100} currency="GEL" count={2} />)
    await userEvent.type(screen.getByLabelText("ფასი მათთვის"), "100")
    await userEvent.click(screen.getByRole("button", { name: "გაგზავნა" }))
    expect(actions.sendFavoriteOffersAction).not.toHaveBeenCalled()
    await userEvent.clear(screen.getByLabelText("ფასი მათთვის"))
    await userEvent.type(screen.getByLabelText("ფასი მათთვის"), "85")
    await userEvent.click(screen.getByRole("button", { name: "გაგზავნა" }))
    expect(await screen.findByText("გაეგზავნა 2 ადამიანს.")).toBeInTheDocument()
    rerender(<FavoriteOfferControl listingId="l1" price={100} currency="GEL" count={0} />)
    expect(screen.getByText("გაეგზავნა 2 ადამიანს.")).toBeInTheDocument()
  })
})

describe("ChatCommercePanel", () => {
  it("gets the offer initiator from the chat page", () => {
    const page = readFileSync("app/dashboard/chats/[chatId]/page.tsx", "utf8")
    expect(page.slice(page.indexOf("const offers: ChatOfferSummary[]"))).toContain("initiated_by: offer.initiated_by")
  })

  const offer = (initiated_by: "buyer" | "seller"): ChatOfferSummary => ({ id: "o1", amount: 80, currency: "GEL", status: "pending", created_at: "", responded_at: null, initiated_by })
  const props = { chatId: "c1", buyerId: "b1", currentUserId: "b1", listingStatus: "active", listingPrice: 100, currency: "GEL", reservedForUserId: null, soldToUserId: null }

  it.each([["buyer", "seller", true], ["seller", "buyer", true], ["buyer", "buyer", false], ["seller", "seller", false]] as const)(
    "as %s with a pending offer from the %s, answer buttons shown: %s", (role, from, shown) => {
      render(<ChatCommercePanel {...props} role={role} initialOffers={[offer(from)]} />)
      expect(Boolean(screen.queryByRole("button", { name: "მიღება და დაჯავშნა" }))).toBe(shown)
    })

  it("routes a seller's amount to the seller offer action", async () => {
    actions.createSellerChatOfferAction.mockResolvedValue({ ok: true, message: "გაეგზავნა." })
    render(<ChatCommercePanel {...props} role="seller" initialOffers={[]} />)
    await userEvent.type(screen.getByLabelText("შესთავაზე ფასი მყიდველს"), "75")
    await userEvent.click(screen.getByRole("button", { name: "შეთავაზება" }))
    await waitFor(() => expect(actions.createSellerChatOfferAction).toHaveBeenCalledWith({ chatId: "c1", amount: 75 }))
    expect(actions.createChatOfferAction).not.toHaveBeenCalled()
  })
})
