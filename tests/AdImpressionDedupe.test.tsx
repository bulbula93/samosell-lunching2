import { render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  AD_IMPRESSION_DEDUPE_MS,
  claimAdImpression,
  resetAdImpressionMemory,
} from "@/lib/ad-impression-dedupe"

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  insert: vi.fn(),
  from: vi.fn(),
  maybeSingle: vi.fn(),
}))

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: mocks.from }),
}))

vi.mock("@/components/privacy/useBrowserConsent", () => ({
  useBrowserConsent: () => ({ analytics: true }),
}))

vi.mock("@/lib/browser-preferences", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/browser-preferences")>()),
  allowsAnalytics: () => true,
}))

const AD_ID = "11111111-1111-4111-8111-111111111111"

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

describe("client impression dedupe", () => {
  beforeEach(() => {
    resetAdImpressionMemory()
    window.sessionStorage.clear()
  })

  it("sends an impression once per ad + placement + page within the window", () => {
    const storage = memoryStorage()
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", 1_000, storage)).toBe(true)
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", 7_000, storage)).toBe(false)
    expect(claimAdImpression(AD_ID, "home_hero_right", "/", 7_000, storage)).toBe(true)
    expect(claimAdImpression(AD_ID, "home_hero_left", "/catalog", 7_000, storage)).toBe(true)
  })

  it("allows the impression again after the server dedupe window", () => {
    const storage = memoryStorage()
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", 0, storage)).toBe(true)
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", AD_IMPRESSION_DEDUPE_MS - 1, storage)).toBe(false)
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", AD_IMPRESSION_DEDUPE_MS, storage)).toBe(true)
  })

  it("survives a full page reload through sessionStorage", () => {
    const storage = memoryStorage()
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", 0, storage)).toBe(true)
    resetAdImpressionMemory() // simulates a new page load
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", 60_000, storage)).toBe(false)
  })

  it("still dedupes in memory when storage is blocked", () => {
    const blocked = {
      getItem: () => { throw new Error("blocked") },
      setItem: () => { throw new Error("blocked") },
    }
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", 0, blocked)).toBe(true)
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", 6_000, blocked)).toBe(false)
  })

  it("ignores corrupted stored data", () => {
    const storage = memoryStorage()
    storage.setItem("samosell:ad-impressions:v1", "{not json")
    expect(claimAdImpression(AD_ID, "home_hero_left", "/", 0, storage)).toBe(true)
  })
})

describe("AdImpressionTracker remounts (carousel rotation)", () => {
  const observers: Array<{ cb: IntersectionObserverCallback }> = []

  beforeEach(() => {
    resetAdImpressionMemory()
    window.sessionStorage.clear()
    observers.length = 0
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 202 }))))
    vi.stubGlobal("IntersectionObserver", class {
      constructor(cb: IntersectionObserverCallback) { observers.push({ cb }) }
      observe() {}
      disconnect() {}
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("sends only one request when the same ad is remounted repeatedly", async () => {
    const { default: AdImpressionTracker } = await import("@/components/ads/AdImpressionTracker")
    const visible = [{ isIntersecting: true, intersectionRatio: 1 }] as unknown as IntersectionObserverEntry[]

    for (let rotation = 0; rotation < 5; rotation += 1) {
      const view = render(<AdImpressionTracker adId={AD_ID} placementKey="home_hero_left" pagePath="/" />)
      observers.at(-1)!.cb(visible, {} as IntersectionObserver)
      view.unmount()
    }

    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe("server ad event recording", () => {
  beforeEach(() => {
    mocks.upsert.mockReset().mockResolvedValue({ error: null })
    mocks.insert.mockReset()
    mocks.from.mockReset().mockReturnValue({ upsert: mocks.upsert, insert: mocks.insert })
  })

  it("writes with ON CONFLICT (dedupe_key) DO NOTHING instead of a plain insert", async () => {
    const { recordResolvedAdEvent } = await import("@/lib/ad-tracking")
    await recordResolvedAdEvent(
      {
        id: AD_ID,
        placement_key: "home_hero_left",
        target_url: null,
        is_active: true,
        starts_at: null,
        ends_at: null,
      },
      { adId: AD_ID, placementKey: "home_hero_left", pagePath: "/", eventType: "impression" },
      { ip: "203.0.113.1", userAgent: "test" },
    )

    expect(mocks.from).toHaveBeenCalledWith("ad_events")
    expect(mocks.insert).not.toHaveBeenCalled()
    expect(mocks.upsert).toHaveBeenCalledTimes(1)
    const [row, options] = mocks.upsert.mock.calls[0]
    expect(options).toEqual({ onConflict: "dedupe_key", ignoreDuplicates: true })
    expect(row).toMatchObject({ ad_id: AD_ID, event_type: "impression", placement_key: "home_hero_left" })
    expect(row.dedupe_key).toMatch(/^[0-9a-f]{64}$/)
  })

  it("logs unexpected database errors", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined)
    mocks.upsert.mockResolvedValue({ error: { code: "42501", message: "denied" } })
    const { recordResolvedAdEvent } = await import("@/lib/ad-tracking")
    await recordResolvedAdEvent(
      { id: AD_ID, placement_key: "home_hero_left", target_url: null, is_active: true, starts_at: null, ends_at: null },
      { adId: AD_ID, placementKey: "home_hero_left", pagePath: "/", eventType: "click" },
      { ip: "203.0.113.1", userAgent: "test" },
    )
    expect(spy).toHaveBeenCalledWith("[ads] event recording failed")
    spy.mockRestore()
  })
})
