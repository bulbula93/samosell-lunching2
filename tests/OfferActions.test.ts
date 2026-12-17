import { beforeEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ rpc: vi.fn(), rows: {} as Record<string, unknown>, user: { id: "u1" } as { id: string } | null, notify: vi.fn(), contact: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/public-marketplace-invalidation", () => ({ invalidatePublicMarketplace: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/notifications", () => ({ notifyChatMessage: m.notify }))
vi.mock("@/lib/growth/server", () => ({ recordBuyerContact: m.contact }))
vi.mock("@/lib/listing-page", () => ({ isValidListingSlug: (value: string) => /^[a-z0-9-]+$/.test(value) }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: m.user } }) },
    from: (table: string) => {
      const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: m.rows[table] ?? null, error: null }) }
      return query
    },
    rpc: m.rpc,
  }),
}))
import { makeListingOfferAction, respondFavoriteOfferAction, sendFavoriteOffersAction } from "@/app/dashboard/chats/commerce-actions"

const uuid = "11111111-1111-4111-8111-111111111111"
const input = { listingId: uuid, listingSlug: "kaba", amount: 80, clientRequestId: uuid }

beforeEach(() => {
  vi.clearAllMocks()
  m.user = { id: "u1" }
  m.rows = { listings: { price: "100.00", status: "active", sale_type: "sell" } }
  m.notify.mockResolvedValue(undefined); m.contact.mockResolvedValue(undefined)
  m.rpc.mockImplementation((name: string) => name === "start_chat_with_message"
    ? { single: async () => ({ data: { chat_id: "c1", message_id: "m1", message_body: "გთავაზობ 80 ₾-ს." }, error: null }) }
    : Promise.resolve({ data: 2, error: null }))
})

describe("makeListingOfferAction", () => {
  it("starts the chat, records the offer and alerts about a new conversation", async () => {
    expect(await makeListingOfferAction(input)).toMatchObject({ ok: true, openChatId: "c1" })
    expect(m.rpc).toHaveBeenCalledWith("create_chat_offer", { p_chat_id: "c1", p_amount: 80 })
    expect(m.notify).toHaveBeenCalledWith(expect.objectContaining({ firstMessage: true }))
  })
  it("does not alert twice in an existing conversation", async () => {
    m.rows.chats = { id: "c1" }
    expect(await makeListingOfferAction(input)).toMatchObject({ ok: true })
    expect(m.notify).not.toHaveBeenCalled()
    expect(m.contact).not.toHaveBeenCalled()
  })
  it.each([
    ["too high", { amount: 101 }, {}], ["zero", { amount: 0 }, {}], ["bad slug", { listingSlug: "../x" }, {}],
    ["gift", {}, { sale_type: "gift" }], ["sold", {}, { status: "sold" }],
  ])("writes nothing for %s", async (_name, change, listing) => {
    Object.assign(m.rows.listings as object, listing)
    expect((await makeListingOfferAction({ ...input, ...change })).ok).toBe(false)
    expect(m.rpc).not.toHaveBeenCalled()
  })
  it("rejects a signed-out caller", async () => {
    m.user = null
    expect((await makeListingOfferAction(input)).ok).toBe(false)
    expect(m.rpc).not.toHaveBeenCalled()
  })
})

it("reports how many people got the discount, and an expired offer", async () => {
  expect(await sendFavoriteOffersAction({ listingId: uuid, amount: 80 })).toMatchObject({ ok: true, message: expect.stringContaining("2") })
  m.rpc.mockResolvedValue({ data: null, error: { message: "offer_expired" } })
  expect(await respondFavoriteOfferAction({ offerId: uuid, listingSlug: "kaba", action: "accept" })).toMatchObject({ ok: false, message: expect.stringContaining("ვადა") })
})
