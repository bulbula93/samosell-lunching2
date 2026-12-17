// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  db: null as unknown, fetchStatus: vi.fn(), reverse: vi.fn(), finalizeRpc: vi.fn(), reverseRpc: vi.fn(), live: true, admin: true,
}))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw Object.assign(new Error(url), { digest: "NEXT_REDIRECT" }) },
  unstable_rethrow: (error: { digest?: string }) => { if (error?.digest === "NEXT_REDIRECT") throw error },
}))
vi.mock("@/lib/auth", () => ({ requireAdminUser: async () => { if (!mocks.admin) throw new Error("not_admin"); return { user: { id: "admin" } } } }))
vi.mock("@/lib/public-marketplace-invalidation", () => ({ invalidatePublicMarketplace: vi.fn(), invalidatePublicAds: vi.fn() }))
vi.mock("@/lib/growth/server", () => ({ scheduleGrowthMetaDelivery: vi.fn(), recordGrowthCheckout: vi.fn() }))
vi.mock("@/lib/admin-activity-email", () => ({ notifyAdminBoostPurchase: vi.fn() }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.db }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => mocks.db }))
vi.mock("@/lib/flitt", async (original) => ({
  ...(await original<typeof import("@/lib/flitt")>()),
  fetchFlittOrderStatus: mocks.fetchStatus,
  reverseFlittOrder: mocks.reverse,
  validateFlittCallback: () => ({ ok: true }),
  getFlittReadiness: () => ({ mode: "live", liveEnabled: mocks.live }),
}))

import { refreshFlittPaymentAttemptAction, refundFlittBoostAction } from "@/app/admin/payments/actions"
import { POST as flittCallback } from "@/app/api/payments/flitt/callback/route"
import { adminReviewBoostOrderAction } from "@/app/dashboard/boosts/actions"
import { flittStatusLabel, paymentFailureReasonLabel } from "@/lib/boosts"
import { resolveFlittAttemptStatus } from "@/lib/flitt"
import { reconcileFlittPayments } from "@/lib/flitt-sync"

type Row = Record<string, unknown>
const ORDER = "c736ba7a-3c73-4264-8003-94e3dd8f0e67"
const ATTEMPT = "a736ba7a-3c73-4264-8003-94e3dd8f0e67"
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
let tables: Record<string, Row[]>

function database() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: "admin" } } }) },
    rpc: async (name: string) => {
      const order = tables.listing_boost_orders[0]
      if (name === "finalize_flitt_boost_payment") {
        mocks.finalizeRpc()
        Object.assign(order, { status: "active", paid_at: ago(0) })
        return { data: { status: "active", activated: true }, error: null }
      }
      mocks.reverseRpc()
      Object.assign(order, { status: "cancelled" })
      return { data: { status: "cancelled", changed: true }, error: null }
    },
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = []
      let values: Row | null = null
      let insert = false
      const run = () => {
        if (insert) { tables[table].push(values!); return [values!] }
        const rows = tables[table].filter((row) => filters.every((match) => match(row)))
        if (values) {
          // Same rule as the live flitt_payment_attempts verification CHECK.
          if (![undefined, null, "status_api"].includes(values.provider_verification_source as string)) return { code: "23514" }
          rows.forEach((row) => Object.assign(row, values))
        }
        return rows.map((row) => ({ ...row }))
      }
      const result = () => { const r = run(); return Array.isArray(r) ? { data: r, error: null } : { data: null, error: r } }
      const query = {
        select: () => query, order: () => query, limit: () => query, or: () => query,
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return query },
        is: (k: string, v: unknown) => { filters.push((r) => (r[k] ?? null) === v); return query },
        in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return query },
        lte: (k: string, v: string) => { filters.push((r) => String(r[k]) <= v); return query },
        gte: (k: string, v: string) => { filters.push((r) => String(r[k]) >= v); return query },
        lt: (k: string, v: string) => { filters.push((r) => String(r[k]) < v); return query },
        update: (v: Row) => { values = v; return query },
        insert: (v: Row) => { values = v; insert = true; return query },
        maybeSingle: async () => { const r = result(); return { data: r.data?.[0] ?? null, error: r.error } },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
      }
      return query
    },
  }
}

function flittSays(providerStatus: string) {
  mocks.fetchStatus.mockImplementation(async (attempt: { status: "pending" }) => ({
    ok: true, paymentId: "777", providerStatus, responseStatus: "success",
    nextStatus: resolveFlittAttemptStatus(attempt.status, ({ approved: "approved", expired: "expired", declined: "declined", reversed: "reversed" } as const)[providerStatus as "approved"] ?? "pending"),
  }))
}
const form = (values: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(values)) f.set(k, v); return f }
const order = () => tables.listing_boost_orders[0]
const attempt = () => tables.flitt_payment_attempts[0]

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  mocks.live = true; mocks.admin = true
  mocks.reverse.mockReset()
  tables = {
    listing_boost_orders: [{ id: ORDER, seller_id: "seller", status: "pending_payment", payment_provider: "flitt", paid_at: null, created_at: ago(60), last_payment_sync_at: ago(60) }],
    flitt_payment_attempts: [{ id: ATTEMPT, order_id: ORDER, boost_order_id: ORDER, ad_order_id: null, amount: 990, currency: "GEL", merchant_id: "1", provider_payment_id: "777", status: "pending", mode: "live", purpose: "boost_order", created_at: ago(60), updated_at: ago(60) }],
    listing_boost_order_events: [],
    profiles: [{ id: "admin", is_admin: true }],
  }
  mocks.db = database()
})

describe("Flitt recovery job", () => {
  it.each(["expired", "declined"])("closes an unpaid order after Flitt reports %s", async (status) => {
    flittSays(status)
    await expect(reconcileFlittPayments()).resolves.toMatchObject({ attempted: 1, failed: 0 })
    expect(order()).toMatchObject({ status: "cancelled", provider_status: status })
    expect(attempt().status).toBe(status)
  })

  it("repairs an order left open behind an already expired attempt", async () => {
    attempt().status = "expired"
    Object.assign(order(), { created_at: ago(66 * 1440), last_payment_sync_at: ago(66 * 1440) })
    flittSays("expired")
    await reconcileFlittPayments()
    expect(order().status).toBe("cancelled")
  })

  it("activates a paid order whose callback was lost", async () => {
    flittSays("approved")
    await reconcileFlittPayments()
    expect(mocks.finalizeRpc).toHaveBeenCalledTimes(1)
    expect(order().status).toBe("active")
  })

  it("leaves an order alone while the customer can still retry", async () => {
    flittSays("processing")
    await reconcileFlittPayments()
    expect(order().status).toBe("pending_payment")
  })

  it("retries orders older than 48 hours only once a day", async () => {
    Object.assign(order(), { created_at: ago(5 * 1440), last_payment_sync_at: ago(60) })
    await expect(reconcileFlittPayments()).resolves.toMatchObject({ attempted: 0 })
  })

  it("does nothing when live payments are off", async () => {
    mocks.live = false
    await expect(reconcileFlittPayments()).resolves.toMatchObject({ enabled: false })
    expect(mocks.fetchStatus).not.toHaveBeenCalled()
  })

  it("does not overwrite a newer callback result", async () => {
    mocks.fetchStatus.mockImplementation(async () => {
      attempt().status = "approved"
      return { providerStatus: "processing", responseStatus: "success", nextStatus: "pending", paymentId: "777" }
    })
    await reconcileFlittPayments()
    expect(attempt().status).toBe("approved")
  })
})

describe("Flitt callback", () => {
  const deliver = () => flittCallback(new Request("https://samosell.invalid", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ order_id: ORDER }),
  }))

  it("closes the unpaid order on expiry and tolerates a duplicate", async () => {
    flittSays("expired")
    expect((await deliver()).status).toBe(200)
    expect(order().status).toBe("cancelled")
    expect((await deliver()).status).toBe(200)
    expect(tables.listing_boost_order_events).toHaveLength(1)
  })

  it("keeps the approval time when the payment is refunded", async () => {
    const approvedAt = ago(5)
    Object.assign(attempt(), { status: "approved", provider_verified_at: approvedAt, provider_verification_source: "status_api" })
    Object.assign(order(), { status: "active", paid_at: approvedAt })
    flittSays("reversed")
    expect((await deliver()).status).toBe(200)
    expect(attempt()).toMatchObject({ status: "reversed", provider_verified_at: approvedAt, provider_verification_source: "status_api" })
  })

  it("never closes a paid order", async () => {
    attempt().status = "approved"; Object.assign(order(), { status: "active", paid_at: ago(5) })
    flittSays("expired")
    await deliver()
    expect(order().status).toBe("active")
  })
})

describe("admin operations", () => {
  it("saves an approval with the source the database accepts and activates it", async () => {
    flittSays("approved")
    await expect(refreshFlittPaymentAttemptAction(form({ attemptId: ATTEMPT }))).rejects.toThrow("flitt_check_approved")
    expect(attempt().provider_verification_source).toBe("status_api")
    expect(order().status).toBe("active")
  })

  it("blocks rejection while the checkout link is payable", async () => {
    flittSays("created")
    await expect(adminReviewBoostOrderAction(form({ orderId: ORDER, decision: "reject" }))).rejects.toThrow("flitt_payment_open")
    expect(order().status).toBe("pending_payment")
  })

  it("delivers the package instead of rejecting a paid order", async () => {
    flittSays("approved")
    await expect(adminReviewBoostOrderAction(form({ orderId: ORDER, decision: "reject" }))).rejects.toThrow("flitt_synced")
    expect(order().status).toBe("active")
  })

  it("refunds once confirmed, with a stable idempotency key", async () => {
    attempt().status = "approved"; Object.assign(order(), { status: "active", paid_at: ago(5) })
    flittSays("reversed")
    await expect(refundFlittBoostAction(form({ attemptId: ATTEMPT, confirmRefund: "yes" }))).rejects.toThrow("flash=flitt_refunded")
    expect(mocks.reverse).toHaveBeenCalledWith(expect.objectContaining({ amount: 990, reverseId: `boostref-${ORDER}` }))
    expect(`boostref-${ORDER}`.length).toBeLessThanOrEqual(50)
    expect(order().status).toBe("cancelled")
  })

  it("switches the package off on a repeated check if that step failed after the refund", async () => {
    attempt().status = "reversed"; Object.assign(order(), { status: "active", paid_at: ago(5) })
    flittSays("reversed")
    await expect(refreshFlittPaymentAttemptAction(form({ attemptId: ATTEMPT }))).rejects.toThrow("flitt_check_reversed")
    expect(order().status).toBe("cancelled")
  })

  it("says the money is already back on a second click and sends nothing to Flitt", async () => {
    attempt().status = "reversed"
    await expect(refundFlittBoostAction(form({ attemptId: ATTEMPT, confirmRefund: "yes" }))).rejects.toThrow("flitt_already_refunded")
    expect(mocks.reverse).not.toHaveBeenCalled()
  })

  it("never refunds without confirmation, admin rights or an approved payment", async () => {
    await expect(refundFlittBoostAction(form({ attemptId: ATTEMPT }))).rejects.toThrow("flitt_refund_confirm")
    await expect(refundFlittBoostAction(form({ attemptId: ATTEMPT, confirmRefund: "yes" }))).rejects.toThrow("flitt_refund_unavailable")
    mocks.admin = false
    await expect(refundFlittBoostAction(form({ attemptId: ATTEMPT, confirmRefund: "yes" }))).rejects.toThrow("not_admin")
    expect(mocks.reverse).not.toHaveBeenCalled()
  })

  it("keeps the package when a refund fails and does not activate an unpaid-out order", async () => {
    attempt().status = "approved"; Object.assign(order(), { status: "active", paid_at: ago(5) })
    mocks.reverse.mockRejectedValue(new Error("timeout"))
    flittSays("approved")
    await expect(refundFlittBoostAction(form({ attemptId: ATTEMPT, confirmRefund: "yes" }))).rejects.toThrow("flitt_refund_failed")
    expect(order().status).toBe("active")
    expect(mocks.finalizeRpc).not.toHaveBeenCalled()
  })
})

it("lets a verified approval win over an earlier failure, but never over a refund", () => {
  expect(resolveFlittAttemptStatus("declined", "approved")).toBe("approved")
  expect(resolveFlittAttemptStatus("failed", "approved")).toBe("approved")
  expect(resolveFlittAttemptStatus("reversed", "approved")).toBe("reversed")
})

it("database blocks deletion during an open checkout and after payment, then releases it", async () => {
  const db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create schema private;
    create table listings(id int primary key);
    create table listing_boost_orders(id int primary key, listing_id int references listings(id) on delete cascade, payment_provider text, status text, paid_at timestamptz, checkout_session_started_at timestamptz, created_at timestamptz default now());
    create table flitt_payment_attempts(boost_order_id int references listing_boost_orders(id) on delete cascade, status text);`)
  await db.exec(readFileSync("supabase/migrations/20261217090000_protect_open_flitt_payments_on_listing_delete.sql", "utf8"))
  await db.exec(`create trigger t before delete on listings for each row execute function private.prevent_listing_delete_with_payment_history();
    insert into listings values (1),(2),(3),(4);
    insert into listing_boost_orders(id,listing_id,payment_provider,status,checkout_session_started_at) values
      (1,1,'flitt','pending_payment',now()),(2,2,'flitt','pending_payment',now()-interval '13 hours'),
      (3,3,'flitt','cancelled',now()),(4,4,'flitt','rejected',now()-interval '2 days');
    insert into flitt_payment_attempts values (1,'pending'),(2,'pending'),(3,'expired'),(4,'approved');`)
  await expect(db.exec("delete from listings where id=1")).rejects.toThrow("listing_has_open_payment")
  await expect(db.exec("delete from listings where id=4")).rejects.toThrow("listing_has_payment_history")
  await db.exec("delete from listings where id in (2,3)")
  expect((await db.query("select id from listings order by id")).rows).toEqual([{ id: 1 }, { id: 4 }])
  await db.close()
}, 30_000)

it("shows sellers Georgian refund text and leaves other reasons unchanged", () => {
  // The reason is written by the reverse_flitt_boost_payment database function.
  const sql = readFileSync("supabase/migrations/20260915090335_reconcile_reversed_flitt_boosts.sql", "utf8")
  expect(sql).toContain("'Flitt status: reversed'")
  expect(paymentFailureReasonLabel("Flitt status: reversed")).toContain("თანხა სრულად დაბრუნდა")
  expect(paymentFailureReasonLabel("სხვა მიზეზი")).toBe("სხვა მიზეზი")
  expect(flittStatusLabel("reversed")).toBe("თანხა დაბრუნებულია")
})
