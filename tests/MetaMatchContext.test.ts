import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createHash } from "node:crypto"
import { CONSENT_COOKIE } from "@/lib/browser-preferences"
import { collectMetaMatchContext, matchKeysForEvent } from "@/lib/growth/meta-match"
import type { GrowthEvent } from "@/lib/growth/shared"

const identity = { eventId: "event-1", eventName: "page_view" as const, anonymousId: "anon-1", userId: "user-1" }
let now: number
function request(marketing = true, headers: Record<string, string> = {}) {
  const consent = encodeURIComponent(JSON.stringify({ version: 1, personalization: false, analytics: true, marketing, updatedAt: now }))
  return new Request("https://samosell.ge/api/growth/events", { headers: {
    cookie: CONSENT_COOKIE + "=" + consent + "; _fbp=fb.1." + now + ".12345",
    referer: "https://samosell.ge/?fbclid=actual_click-1&private=secret",
    "user-agent": "Example browser",
    "x-vercel-forwarded-for": "203.0.113.10",
    ...headers,
  } })
}
function event(overrides: Partial<GrowthEvent> = {}): GrowthEvent {
  return { event_id: identity.eventId, event_name: identity.eventName, anonymous_id: identity.anonymousId, user_id: identity.userId, marketing_consent: true, occurred_at: new Date(now).toISOString(), ...overrides }
}
beforeEach(() => {
  now = Date.now()
  vi.stubEnv("META_CAPI_ENABLED", "true")
  vi.stubEnv("META_CAPI_MATCH_KEYS_ENABLED", "true")
  vi.stubEnv("VERCEL", "1")
})
afterEach(() => { vi.unstubAllEnvs() })
describe("Request-scoped Meta match keys", () => {
  it("requires the feature flag and marketing consent", () => {
    expect(collectMetaMatchContext(request(false), identity)).toBeUndefined()
    vi.stubEnv("META_CAPI_MATCH_KEYS_ENABLED", "false")
    expect(collectMetaMatchContext(request(), identity)).toBeUndefined()
  })
  it("uses real cookie/click data and hashes verified email, without leaking the URL", () => {
    const ctx = collectMetaMatchContext(request(), identity, " User@Example.com ", now)!
    expect(ctx.keys).toEqual({
      fbp: "fb.1." + now + ".12345",
      fbc: "fb.1." + now + ".actual_click-1",
      client_ip_address: "203.0.113.10",
      client_user_agent: "Example browser",
      em: [createHash("sha256").update("user@example.com").digest("hex")],
    })
    expect(JSON.stringify(ctx)).not.toMatch(/private=|User@Example/)
    expect(matchKeysForEvent(event(), ctx)).toEqual(ctx.keys)
  })
  it("does not reuse match data for another event, visitor, account or revoked consent", () => {
    const ctx = collectMetaMatchContext(request(), identity)!
    for (const override of [{ event_id: "other" }, { anonymous_id: "other" }, { user_id: "other" }, { marketing_consent: false }, { occurred_at: new Date(now - 300_000).toISOString() }]) {
      expect(matchKeysForEvent(event(override), ctx)).toEqual({})
    }
    expect(matchKeysForEvent(event(), undefined)).toEqual({})
  })
  it("does not invent click IDs or trust cross-origin refs, malformed IPs or anonymous email", () => {
    const ctx = collectMetaMatchContext(request(true, { referer: "https://other.example/?fbclid=bad", "x-vercel-forwarded-for": "203.0.113.10, 198.51.100.1" }), { ...identity, userId: null }, "user@example.com")!
    expect(ctx.keys).not.toHaveProperty("fbc")
    expect(ctx.keys).not.toHaveProperty("client_ip_address")
    expect(ctx.keys).not.toHaveProperty("em")
  })
  it("preserves valid existing fbc without fabricating a fresh timestamp", () => {
    const req = request(true, { referer: "https://samosell.ge/catalog" })
    const value = "fb.1." + (now - 5000) + ".existing_click"
    req.headers.set("cookie", req.headers.get("cookie") + "; _fbc=" + value)
    expect(collectMetaMatchContext(req, identity)?.keys.fbc).toBe(value)
  })
  it("does not accept an IP outside the Vercel boundary", () => {
    vi.stubEnv("VERCEL", "0")
    expect(collectMetaMatchContext(request(), identity)?.keys).not.toHaveProperty("client_ip_address")
  })
  it("rejects ambiguous click query parameters and expired browser cookies", () => {
    const req = request(true, { referer: "https://samosell.ge/?fbclid=first&fbclid=second" })
    req.headers.set("cookie", req.headers.get("cookie")!.replace(/_fbp=[^;]+/, "_fbp=fb.1." + (now - 91 * 86400_000) + ".12345"))
    const ctx = collectMetaMatchContext(req, identity, undefined, now)!
    expect(ctx.keys).not.toHaveProperty("fbc")
    expect(ctx.keys).not.toHaveProperty("fbp")
  })
  it("does not enrich after CAPI is disabled or the request context is stale or in the future", () => {
    const ctx = collectMetaMatchContext(request(), identity, undefined, now)!
    vi.stubEnv("META_CAPI_ENABLED", "false")
    expect(matchKeysForEvent(event(), ctx)).toEqual({})
    expect(collectMetaMatchContext(request(), identity)).toBeUndefined()
    vi.stubEnv("META_CAPI_ENABLED", "true")
    expect(matchKeysForEvent(event(), { ...ctx, capturedAt: now - 180_000 })).toEqual({})
    expect(matchKeysForEvent(event(), { ...ctx, capturedAt: now + 180_000 })).toEqual({})
    expect(matchKeysForEvent(event(), { ...ctx, capturedAt: NaN })).toEqual({})
    expect(matchKeysForEvent(event({ event_name: "listing_started" }), ctx)).toEqual({})
  })
  it("rejects analytics denial even with a marketing flag and omits unverified email", () => {
    const req = request()
    const denied = encodeURIComponent(JSON.stringify({ version: 1, personalization: false, analytics: false, marketing: true, updatedAt: now }))
    req.headers.set("cookie", CONSENT_COOKIE + "=" + denied)
    expect(collectMetaMatchContext(req, identity)).toBeUndefined()
    expect(collectMetaMatchContext(request(), identity, undefined)?.keys).not.toHaveProperty("em")
  })

})
