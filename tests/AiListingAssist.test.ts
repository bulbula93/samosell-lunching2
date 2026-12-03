// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  user: null as null | { id: string },
  rpc: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: (...args: unknown[]) => ({ single: () => state.rpc(...args) }),
  })),
}))
vi.mock("next/headers", () => ({ cookies: vi.fn() }))

import { POST } from "@/app/api/listings/ai-assist/route"
import {
  AI_ASSIST_MAX_IMAGE_BYTES,
  AiAssistError,
  parseImageDataUrl,
  requestAiListingSuggestion,
  sanitizeAiSuggestion,
} from "@/lib/ai-listing-assist"

const TINY_JPEG = `data:image/jpeg;base64,${Buffer.from("fake-jpeg-bytes").toString("base64")}`

function request(body: unknown, origin = "https://samosell.example") {
  return new Request("https://samosell.example/api/listings/ai-assist", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  })
}

function geminiResponse(json: unknown, ok = true) {
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] }),
    { status: ok ? 200 : 500, headers: { "content-type": "application/json" } },
  )
}

const validModelOutput = {
  title: "Zara-ს შავი ტყავის ქურთუკი",
  description: "შავი ტყავის ქურთუკი, ფოტოზე ხილული დაზიანების გარეშე.",
  categorySlug: "women",
  gender: "women",
  condition: "like_new",
  brandName: "Zara",
  color: "შავი",
  material: "ტყავი",
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  state.user = null
  state.rpc.mockReset()
  state.rpc.mockResolvedValue({ data: { allowed: true, current_count: 1, limit_count: 60, retry_after_seconds: 0 }, error: null })
})

describe("sanitizeAiSuggestion", () => {
  it("keeps valid fields", () => {
    expect(sanitizeAiSuggestion(validModelOutput)).toEqual(validModelOutput)
  })

  it("drops values outside the listing form's enums and limits", () => {
    const result = sanitizeAiSuggestion({
      title: "ab",
      description: "x".repeat(3001),
      categorySlug: "electronics",
      gender: "other",
      condition: "broken",
      brandName: "unknown",
      color: "",
      material: 42,
    })
    expect(result).toEqual({})
  })

  it("ignores non-object input", () => {
    expect(sanitizeAiSuggestion(null)).toEqual({})
    expect(sanitizeAiSuggestion(["title"])).toEqual({})
    expect(sanitizeAiSuggestion("{}")).toEqual({})
  })

  it("strips control characters and keeps titles on one line", () => {
    const result = sanitizeAiSuggestion({ title: "შავი\nქურთუკი\u0007" })
    expect(result.title).toBe("შავი ქურთუკი")
  })
})

describe("parseImageDataUrl", () => {
  it("accepts JPEG, PNG and WEBP data URLs", () => {
    expect(parseImageDataUrl(TINY_JPEG)?.mimeType).toBe("image/jpeg")
    expect(parseImageDataUrl(TINY_JPEG.replace("jpeg", "png"))?.mimeType).toBe("image/png")
    expect(parseImageDataUrl(TINY_JPEG.replace("jpeg", "webp"))?.mimeType).toBe("image/webp")
  })

  it("rejects other types, malformed input and oversized images", () => {
    expect(parseImageDataUrl(TINY_JPEG.replace("jpeg", "svg+xml"))).toBeNull()
    expect(parseImageDataUrl("data:image/jpeg;base64,***")).toBeNull()
    expect(parseImageDataUrl("https://example.com/a.jpg")).toBeNull()
    const huge = "A".repeat(Math.ceil((AI_ASSIST_MAX_IMAGE_BYTES + 10) / 3) * 4)
    expect(parseImageDataUrl(`data:image/jpeg;base64,${huge}`)).toBeNull()
  })
})

describe("requestAiListingSuggestion", () => {
  const image = parseImageDataUrl(TINY_JPEG)!

  it("sends the key in a header, never in the URL, and returns sanitized fields", async () => {
    const fetchImpl = vi.fn(async () => geminiResponse({ ...validModelOutput, categorySlug: "cars" }))
    const result = await requestAiListingSuggestion(image, { apiKey: "secret-key", fetchImpl })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).not.toContain("secret-key")
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-key")
    expect(result.categorySlug).toBeUndefined()
    expect(result.title).toBe(validModelOutput.title)
  })

  it("maps provider failures to typed errors", async () => {
    await expect(
      requestAiListingSuggestion(image, { apiKey: "k", fetchImpl: async () => geminiResponse({}, false) }),
    ).rejects.toMatchObject({ code: "provider_error" })

    await expect(
      requestAiListingSuggestion(image, { apiKey: "k", fetchImpl: async () => geminiResponse({ title: "x" }) }),
    ).rejects.toMatchObject({ code: "empty_result" })

    const abort = Object.assign(new Error("aborted"), { name: "AbortError" })
    await expect(
      requestAiListingSuggestion(image, { apiKey: "k", fetchImpl: async () => { throw abort } }),
    ).rejects.toBeInstanceOf(AiAssistError)
  })
})

describe("POST /api/listings/ai-assist", () => {
  it("is disabled when no API key is configured", async () => {
    vi.stubEnv("GEMINI_API_KEY", "")
    state.user = { id: "user-1" }
    const response = await POST(request({ image: TINY_JPEG }))
    expect(response.status).toBe(503)
  })

  it("rejects cross-origin requests", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k")
    const response = await POST(request({ image: TINY_JPEG }, "https://evil.example"))
    expect(response.status).toBe(403)
  })

  it("rejects anonymous users before any provider call", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k")
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    const response = await POST(request({ image: TINY_JPEG }))
    expect(response.status).toBe(401)
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(state.rpc).not.toHaveBeenCalled()
  })

  it("rejects invalid images", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k")
    state.user = { id: "user-1" }
    const response = await POST(request({ image: "data:text/html;base64,PGgxPg==" }))
    expect(response.status).toBe(400)
  })

  it("stops when the rate limit is reached", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k")
    state.user = { id: "user-1" }
    state.rpc.mockResolvedValue({ data: { allowed: false, current_count: 60, limit_count: 60, retry_after_seconds: 120 }, error: null })
    const fetchSpy = vi.spyOn(globalThis, "fetch")
    const response = await POST(request({ image: TINY_JPEG }))
    expect(response.status).toBe(429)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it("returns a sanitized suggestion for a signed-in user", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k")
    state.user = { id: "user-1" }
    vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiResponse(validModelOutput))
    const response = await POST(request({ image: TINY_JPEG }))
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toContain("no-store")
    const body = (await response.json()) as { suggestion: unknown }
    expect(body.suggestion).toEqual(validModelOutput)
  })
})
