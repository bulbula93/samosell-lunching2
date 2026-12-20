// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { makeListing } from "@/tests/fixtures"

const mocks = vi.hoisted(() => ({ catalog: vi.fn(), totals: vi.fn() }))
const client = (read: unknown) => ({ from: () => {
  const query: Record<string, unknown> = { abortSignal: read }
  for (const name of ["select", "eq", "order", "limit"]) query[name] = () => query
  return query
} })
vi.mock("@/lib/supabase/public-server", () => ({ createPublicServerClient: () => client(mocks.catalog) }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => client(mocks.totals) }))
vi.mock("next/cache", () => ({ unstable_cache: (load: unknown) => load }))

const row = (id: string, favorites: number, legacyViews: number) => ({ ...makeListing(), id, seller_username: id, seller_id: undefined, favorites_count: favorites, views_count: legacyViews })
const popular = async () => (await (await import("@/lib/home-page")).getPublicHomePageData()).popularItems

beforeEach(() => {
  vi.resetModules()
  mocks.catalog.mockReset().mockResolvedValue({ data: [row("old-counter", 0, 99), row("seen", 0, 0), row("most-seen", 0, 0), row("favorite", 1, 0)], count: 4, error: null, status: 200 })
  mocks.totals.mockReset()
})

describe("homepage popular block", () => {
  it("ranks by favorites, then real views, and keeps the private totals out of the page data", async () => {
    mocks.totals.mockResolvedValue({ data: [{ listing_id: "most-seen", measured_views: 14 }, { listing_id: "seen", measured_views: 5 }], error: null })
    const items = await popular()
    expect(items.map((item) => item.id)).toEqual(["favorite", "most-seen", "seen", "old-counter"])
    expect(JSON.stringify(items)).not.toContain("14")
  })
  it("still renders when the totals fail", async () => {
    mocks.totals.mockRejectedValue(new Error("down"))
    expect((await popular()).map((item) => item.id)).toEqual(["favorite", "old-counter", "seen", "most-seen"])
    mocks.totals.mockResolvedValue({ data: null, error: { message: "denied" } })
    expect(await popular()).toHaveLength(4)
  })
  it("drops slow totals after 1.5 seconds instead of holding up the homepage", async () => {
    vi.useFakeTimers()
    try {
      mocks.totals.mockImplementation(() => new Promise(() => {}))
      const page = popular()
      await vi.advanceTimersByTimeAsync(1500)
      expect(await page).toHaveLength(4)
      expect(mocks.totals.mock.calls[0][0].aborted).toBe(true)
    } finally { vi.useRealTimers() }
  })
})
