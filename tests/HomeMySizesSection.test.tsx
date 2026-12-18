import { render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { makeListing } from "@/tests/fixtures"

const state = vi.hoisted(() => ({ value: null as { mySizes?: string[] } | null, personalization: true }))
vi.mock("@/components/home/HomePersonalizationProvider", () => ({ useHomePersonalization: () => state.value }))
vi.mock("@/components/privacy/useBrowserConsent", () => ({ useBrowserConsent: () => ({ personalization: state.personalization }) }))
import HomeMySizesSection from "@/components/home/HomeMySizesSection"
import { clearRecommendationCache } from "@/components/listings/RecommendedForYouRail"

const fetchMock = vi.fn()
beforeEach(() => {
  clearRecommendationCache()
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ items: [makeListing({ size_label: "M" })], mySizes: ["clothing:M"] }) })
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

it.each([["guest", null, true], ["no sizes", { mySizes: [] }, true], ["no consent", { mySizes: ["clothing:M"] }, false]])(
  "makes no request for: %s", async (_name, value, consent) => {
    state.value = value; state.personalization = consent
    const { container } = render(<HomeMySizesSection />)
    await Promise.resolve()
    expect(container.textContent).toBe("")
    expect(fetchMock).not.toHaveBeenCalled()
  })

it("shows items and links to the saved size", async () => {
  state.value = { mySizes: ["clothing:M"] }; state.personalization = true
  render(<HomeMySizesSection />)
  await waitFor(() => expect(screen.getByRole("link", { name: "M" })).toHaveAttribute("href", "/catalog?size=M"))
  expect(screen.getAllByText(makeListing().title).length).toBeGreaterThan(0)
})

it("orders and deduplicates shortcuts without merging adult and children's shoes", async () => {
  const mySizes = ["kids_shoes:35", "clothing:L", "shoes:35", "clothing:S", "shoes:35"]
  state.value = { mySizes }
  state.personalization = true
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ items: [makeListing()], mySizes }) })
  render(<HomeMySizesSection />)
  const nav = await screen.findByRole("navigation", { name: "ნივთები ჩემს ზომაში" })
  const links = within(nav).getAllByRole("link")
  expect(links.map((link) => link.textContent)).toEqual(["S", "L", "35 (ზრდასრული)", "35 (ბავშვი)", "შეცვლა"])
  expect(links[2]).toHaveAttribute("href", "/catalog?size=35&gender=adult")
  expect(links[3]).toHaveAttribute("href", "/catalog?size=35&gender=kids")
})
