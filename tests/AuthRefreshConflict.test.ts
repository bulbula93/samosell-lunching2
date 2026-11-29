import { createServerClient } from "@supabase/ssr"
import { afterEach, describe, expect, it, vi } from "vitest"
import { isRefreshTokenRequest, withRefreshConflictRetry } from "@/lib/supabase/auth-refresh-fetch"

const TOKEN_URL = "https://example.supabase.co/auth/v1/token?grant_type=refresh_token"
const COOKIE_NAME = "sb-example-auth-token"

function conflict() {
  return Response.json(
    { code: "refresh_token_conflict", message: "Too many concurrent token refresh requests on the same session or refresh token" },
    { status: 409 },
  )
}

function makeSession(refreshToken: string, expiresAt: number) {
  return {
    access_token: `access-${refreshToken}`,
    refresh_token: refreshToken,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    user: { id: "user-1", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date(0).toISOString() },
  }
}

function serverClientWith(base: typeof fetch) {
  const expired = makeSession("refresh-1", Math.floor(Date.now() / 1000) - 60)
  const jar = new Map([[COOKIE_NAME, `base64-${Buffer.from(JSON.stringify(expired)).toString("base64url")}`]])
  const removed: string[] = []
  const supabase = createServerClient("https://example.supabase.co", "publishable-key", {
    global: { fetch: withRefreshConflictRetry(base) },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const { name, value } of cookies) {
          if (!value) {
            removed.push(name)
            jar.delete(name)
          } else jar.set(name, value)
        }
      },
    },
  })
  return { supabase, jar, removed }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("auth refresh conflict handling", () => {
  it("only targets refresh-token requests", () => {
    expect(isRefreshTokenRequest(TOKEN_URL)).toBe(true)
    expect(isRefreshTokenRequest("https://example.supabase.co/auth/v1/token?grant_type=pkce")).toBe(false)
    expect(isRefreshTokenRequest("https://example.supabase.co/rest/v1/listings")).toBe(false)
  })

  it("leaves 409s from other endpoints untouched", async () => {
    const wrapped = withRefreshConflictRetry(vi.fn(async () => conflict()) as unknown as typeof fetch)
    const response = await wrapped("https://example.supabase.co/rest/v1/offers", { method: "POST" })
    expect(response.status).toBe(409)
  })

  it("reports a refresh conflict as retryable", async () => {
    const wrapped = withRefreshConflictRetry(vi.fn(async () => conflict()) as unknown as typeof fetch)
    const response = await wrapped(TOKEN_URL, { method: "POST", body: "{}" })
    expect(response.status).toBe(503)
  })

  it("picks up the winning session after a conflict instead of signing out", async () => {
    const fresh = makeSession("refresh-2", Math.floor(Date.now() / 1000) + 3600)
    const base = vi.fn()
      .mockResolvedValueOnce(conflict())
      .mockResolvedValueOnce(Response.json(fresh, { status: 200 }))
    const { supabase, jar, removed } = serverClientWith(base as unknown as typeof fetch)

    const { data, error } = await supabase.auth.getSession()

    expect(error).toBeNull()
    expect(data.session?.refresh_token).toBe("refresh-2")
    expect(removed).toEqual([])
    expect(jar.get(COOKIE_NAME)).toContain("base64-")
    expect(base).toHaveBeenCalledTimes(2)
  })

  it("keeps the auth cookies when the conflict persists", async () => {
    vi.useFakeTimers()
    const base = vi.fn(async () => conflict())
    const { supabase, removed } = serverClientWith(base as unknown as typeof fetch)

    const pending = supabase.auth.getSession()
    await vi.advanceTimersByTimeAsync(31_000)
    const { error } = await pending

    expect(error?.name).toBe("AuthRetryableFetchError")
    expect(removed).toEqual([])
  })
})
