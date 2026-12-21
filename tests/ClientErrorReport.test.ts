import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { POST } from "@/app/api/monitoring/client-error/route"
import { clientErrorMessage, clientErrorRoute, summarizeClientError } from "@/lib/client-error"

const IPHONE_INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit Instagram 300.0"
const post = (body: string, headers: Record<string, string> = {}) =>
  POST(new Request("https://samosell.ge/api/monitoring/client-error", { method: "POST", body, headers: { "user-agent": IPHONE_INSTAGRAM, origin: "https://samosell.ge", ...headers } }))
let log: ReturnType<typeof vi.spyOn>
beforeEach(() => { log = vi.spyOn(console, "error").mockImplementation(() => undefined) })
afterEach(() => { vi.restoreAllMocks() })

describe("Cleaning a browser error", () => {
  it.each([
    ["mail me at nino.k@example.com now", "mail me at [email] now"],
    ["call +995 555 12 34 56", "call [number]"],
    ["call 577123456", "call [number]"],
    ["row 43ddc03a-73b6-4d11-993d-046640413655 missing", "row [id] missing"],
    ["GET https://x.supabase.co/rest/v1/profiles?username=eq.nino failed", "GET [url] failed"],
    ["bad eyJhbGciOi.eyJzdWIi.c2lnbmF0", "bad [token]"],
    [`Unexpected "${"private words ".repeat(5)}" here`, 'Unexpected "[text]" here'],
    ["line one\nfake [client_error] line", "line one fake [client_error] line"],
    ["Cannot read properties of undefined (reading 'map')", "Cannot read properties of undefined (reading 'map')"],
    ["Minified React error #418", "Minified React error #418"],
    [undefined, "unknown"],
  ])("%j -> %j", (input, expected) => { expect(clientErrorMessage(input)).toBe(expected) })
  it("limits the length", () => { expect(clientErrorMessage("ab ".repeat(900)).length).toBeLessThanOrEqual(200) })
  it.each([
    ["/", "/"], ["/register", "/register"], ["/catalog/women/jeans", "/catalog/women/jeans"],
    ["/seller/nino?phone=555", "/seller/[username]"], ["/seller/nino/followers", "/seller/[username]/followers"],
    ["/listing/zara-dress-3b225f62", "/listing/[slug]"], ["/dashboard/listings/new", "/dashboard/listings/new"],
    ["/dashboard/listings/43ddc03a-73b6-4d11-993d-046640413655/edit", "/dashboard/listings/[id]/edit"],
    ["/dashboard/chats/abc", "/dashboard/chats/[id]"], ["/ნინო", "/[id]"],
  ])("route %s -> %s", (input, expected) => { expect(clientErrorRoute(input)).toBe(expected) })
  it("keeps our own file and line but not foreign addresses", () => {
    const at = (source: string) => summarizeClientError({ type: "error", message: "x", path: "/", source, line: 3, column: 9 }, { host: "samosell.ge", userAgent: "" })?.location
    expect(at("https://samosell.ge/_next/static/chunks/123-abc.js?dpl=1")).toBe("123-abc.js:3:9")
    expect(at("https://samosell.ge/seller/nino")).toBe("page:3:9")
    expect(at("https://connect.facebook.net/en_US/fbevents.js")).toBe("external-script")
    expect(at("chrome-extension://abcdef/x.js")).toBe("browser-extension")
  })
})

describe("Client error endpoint", () => {
  it("logs one cleaned line", async () => {
    const response = await post(JSON.stringify({ type: "error", message: "TypeError: x for nino@example.com", path: "/seller/nino", cookie: "secret" }))
    expect(response.status).toBe(204)
    expect(log.mock.calls).toEqual([["[client_error] TypeError: x for [email] | error | /seller/[username] | unknown | ios/instagram-app"]])
  })
  it("ignores other sites, bots, malformed, unknown and oversized reports", async () => {
    const good = JSON.stringify({ type: "error", message: "x", path: "/" })
    expect((await post(good, { origin: "https://evil.example" })).status).toBe(403)
    await post(good, { "user-agent": "Googlebot/2.1" })
    await post("not json"); await post("[]"); await post("null")
    await post(JSON.stringify({ type: "anything", message: "x" }))
    await post(JSON.stringify({ type: "error", message: "x".repeat(9000) }))
    expect(log).not.toHaveBeenCalled()
  })
})

describe("Reporting from the browser", () => {
  const beacon = vi.fn()
  beforeEach(() => { vi.resetModules(); beacon.mockReset(); Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true }) })
  it("sends each error once, at most five per page load, and skips harmless noise", async () => {
    const { reportClientError } = await import("@/lib/report-client-error")
    reportClientError("error", "ResizeObserver loop completed with undelivered notifications.")
    expect(beacon).not.toHaveBeenCalled()
    for (let i = 0; i < 10; i += 1) { reportClientError("error", `problem ${i}`); reportClientError("error", `problem ${i}`) }
    expect(beacon).toHaveBeenCalledTimes(5)
  })
  it("describes rejections without dumping objects, and never throws", async () => {
    const { reportClientError } = await import("@/lib/report-client-error")
    reportClientError("unhandledrejection", { phone: "555" })
    reportClientError("error_page", new TypeError("boom"))
    expect(beacon.mock.calls.map(([, body]) => JSON.parse(body).message)).toEqual(["non_error_rejection", "TypeError: boom"])
    beacon.mockImplementation(() => { throw new Error("blocked") })
    expect(() => reportClientError("error", "another")).not.toThrow()
  })
})
