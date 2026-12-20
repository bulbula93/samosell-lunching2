// @vitest-environment node
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { pageByViews, parsePickCommand, pickResultText, picksPath } from "@/lib/admin-picks"
import { buildWeeklyPlan } from "@/lib/social/agents/strategy"
import { runPlanningCycle } from "@/lib/social/orchestrator"
import { resolveSocialRuntime } from "@/lib/social/runtime"
import { MemorySocialStore } from "@/lib/social/store"
import type { CandidateListing } from "@/lib/social/types"

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"
const form = (entries: [string, string][]) => { const f = new FormData(); entries.forEach(([k, v]) => f.append(k, v)); return f }

describe("admin picks form", () => {
  it("reads bulk and single-card commands", () => {
    expect(parsePickCommand(form([["command", "gift"], ["listingId", ID], ["listingId", ID], ["productId", "combo_7d"], ["weeks", "2"]])))
      .toEqual({ kind: "gift", listingIds: [ID], productId: "combo_7d", weeks: 2 })
    expect(parsePickCommand(form([["command", "social:queued"], ["listingId", ID]]))).toEqual({ kind: "social", listingIds: [ID], mode: "queued" })
    expect(parsePickCommand(form([["command", `social:clear:${ID}`], ["listingId", "ignored"]]))).toEqual({ kind: "social", listingIds: [ID], mode: "clear" })
    expect(parsePickCommand(form([["command", `remove:${ID}:vip_7d`]]))).toEqual({ kind: "removeBoost", listingId: ID, productId: "vip_7d" })
  })
  it("rejects empty and malformed input", () => {
    expect(parsePickCommand(form([["command", "gift"]]))).toEqual({ kind: "error", code: "nothing_selected" })
    for (const bad of [
      [["command", "gift"], ["listingId", "x"], ["productId", "vip_7d"], ["weeks", "1"]],
      [["command", "gift"], ["listingId", ID], ["productId", "free_money"], ["weeks", "1"]],
      [["command", "gift"], ["listingId", ID], ["productId", "vip_7d"], ["weeks", "52"]],
      [["command", "remove:x:vip_7d"]], [["command", "social:publish"], ["listingId", ID]], [["listingId", ID]],
    ] as [string, string][][]) expect(parsePickCommand(form(bad))).toEqual({ kind: "error", code: "invalid_input" })
  })
  it("keeps the filter in the return link and never leaves the page", () => {
    expect(picksPath({ q: "კაბა", filter: "queued", page: 2, ok: "removed" })).toBe(`/admin/picks?q=${encodeURIComponent("კაბა")}&filter=queued&page=2&ok=removed`)
    expect(picksPath({ filter: "//evil", page: Number.NaN })).toBe("/admin/picks")
  })
  it("sorts by real views, newest first on ties, and pages correctly", () => {
    const views = new Map([["b", 3], ["d", 9]])
    expect(pageByViews(["a", "b", "c", "d"], views, 1, 3)).toEqual(["d", "b", "a"])
    expect(pageByViews(["a", "b", "c", "d"], views, 2, 3)).toEqual(["c"])
    expect(picksPath({ filter: "promoted", sort: "views", page: 2 })).toBe("/admin/picks?filter=promoted&sort=views&page=2")
    expect(picksPath({ sort: "drop" })).toBe("/admin/picks")
    const page = readFileSync("app/admin/picks/page.tsx", "utf8")
    expect(page).toContain("listing_view_totals")
    expect(page.indexOf("await requireAdminUser")).toBeLessThan(page.indexOf("    loadViews(),"))
  })
  it("explains results, including skipped listings", () => {
    expect(pickResultText("gift_3_0")).toBe("უფასო პაკეტი მიეცა 3 განცხადებას.")
    expect(pickResultText("gift_1_2")).toContain("გამოტოვებულია 2")
    expect(pickResultText("<script>")).toBe("მოქმედება ვერ შესრულდა.")
  })
})

const item = (n: number, isGift = false): CandidateListing => ({ id: `item-${n}`, slug: `item-${n}`, title: `ნივთი ${n}`, brand: null, category: "კაბა", priceGel: isGift ? 0 : 20, city: "თბილისი", imageUrl: `https://lxsvjzbiuewgwpajqrwr.supabase.co/storage/v1/object/public/listing-images/${n}.jpg`, isGift })
const WEEK = "2026-12-28"
const auto = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => item(n))
const plan = (extra: object = {}) => buildWeeklyPlan({ weekStart: WEEK, listings: auto, platforms: ["facebook"], ...extra })
const ids = (slots: ReturnType<typeof plan>) => slots.flatMap((s) => [s.listing, ...s.listings]).filter((l) => l !== null).map((l) => l.id)

describe("weekly plan with admin picks", () => {
  it("uses picks first, in order, then fills automatically", () => {
    expect(ids(plan({ picks: [item(20), item(21), item(22)] }))).toEqual(["item-20", "item-21", "item-22", "item-1", "item-2", "item-3"])
  })
  it("lets an explicit pick repeat even if it was featured recently", () => {
    expect(ids(plan({ picks: [item(20)], excludeListingIds: ["item-20"] }))[0]).toBe("item-20")
  })
  it("picks only: never chooses by itself", () => {
    const slots = plan({ picks: [item(20)], picksOnly: true })
    expect(ids(slots)).toEqual(["item-20"])
    expect(ids(plan({ picksOnly: true }))).toEqual([])
    expect(slots.filter((s) => s.pillar === "trust")).toHaveLength(1)
  })
  it("a slot that already has a post does not use up a pick", () => {
    const slots = plan({ picks: [item(20)], takenSlotKeys: [`plan:${WEEK}:0:featured_listing`] })
    expect(slots[0].listing?.id).toBe("item-1")
    expect(slots.find((s) => s.pillar === "featured_listing" && s.listing?.id === "item-20")).toBeTruthy()
  })
})

describe("planning cycle with admin picks", () => {
  const now = new Date("2026-12-24T08:20:00Z")
  const runtime = resolveSocialRuntime({ VERCEL_ENV: "preview" })
  function setup(control = {}) {
    const store = new MemorySocialStore(() => now, { killSwitch: false, ...control })
    store.listings = [...auto, item(20), item(21)]
    return { store, ctx: { store, runtime, now: () => now } }
  }
  const usedIds = (store: MemorySocialStore) => [...store.posts.values()].map((p) => p.listingId).filter(Boolean)

  it("features the pick once, marks it used and still waits for approval", async () => {
    const { store, ctx } = setup()
    store.picks = [{ listingId: "item-20", mode: "queued", usedAt: null }]
    await runPlanningCycle(ctx, { target: "next" })
    const post = [...store.posts.values()].find((p) => p.listingId === "item-20")
    expect(post?.status).toBe("ready_for_review")
    expect(store.picks[0].usedAt).not.toBeNull()
    expect(store.jobs.size).toBe(0)
  })
  it("never uses a blocked listing", async () => {
    const { store, ctx } = setup()
    store.picks = [{ listingId: "item-1", mode: "blocked", usedAt: null }]
    await runPlanningCycle(ctx, { target: "next" })
    expect(usedIds(store)).not.toContain("item-1")
    expect([...store.posts.values()].some((p) => p.mediaUrls.some((url) => url.endsWith("/1.jpg")))).toBe(false)
  })
  it("re-running the same week does not consume a new pick", async () => {
    const { store, ctx } = setup()
    await runPlanningCycle(ctx, { target: "next" })
    store.picks = [{ listingId: "item-21", mode: "queued", usedAt: null }]
    const second = await runPlanningCycle(ctx, { target: "next" })
    expect(second.created).toBe(0)
    expect(store.picks[0].usedAt).toBeNull()
  })
  it("picks only with an empty queue creates general posts, not listing posts", async () => {
    const { store, ctx } = setup({ picksOnly: true })
    const result = await runPlanningCycle(ctx, { target: "next" })
    expect(result.created).toBeGreaterThan(0)
    expect(usedIds(store)).toEqual([])
  })
})

describe("admin lists stay cheap", () => {
  it("does not prefetch dozens of listing or edit pages", () => {
    expect(readFileSync("app/admin/picks/page.tsx", "utf8")).toContain("href={`/listing/${item.slug}`} prefetch={false}")
    expect(readFileSync("app/admin/social/page.tsx", "utf8")).toContain("href={`/admin/social/edit/${post.id}`} prefetch={false}")
  })
})
