import { isReadOnlyPreview, previewSafeFetch } from "@/lib/preview-read-only"

// Supabase Auth answers 409 ("Too many concurrent token refresh requests on the
// same session or refresh token") when several requests refresh one session at
// the same time — e.g. a tab waking up after the access token expired, firing
// RSC prefetches, API calls and the browser refresh together. auth-js treats
// 409 as a fatal refresh error and, when the access token has already expired,
// removes the session: the SSR clients then clear the auth cookies and the user
// is signed out even though another parallel request refreshed successfully.
//
// Report the conflict as a retryable 503 instead: auth-js then keeps the session
// and retries with its own short backoff (200 ms, 400 ms, ...), and the retry gets
// the session the winning refresh created via Auth's refresh-token reuse interval.
function requestUrl(input: RequestInfo | URL) {
  if (typeof input === "string") return input
  if (input instanceof URL) return input.href
  return input.url
}

export function isRefreshTokenRequest(input: RequestInfo | URL) {
  const url = requestUrl(input)
  return url.includes("/auth/v1/token") && url.includes("grant_type=refresh_token")
}

export function withRefreshConflictRetry(baseFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await baseFetch(input, init)
    if (response.status !== 409 || !isRefreshTokenRequest(input)) return response

    await response.body?.cancel().catch(() => undefined)
    return Response.json(
      { code: "refresh_conflict", message: "Concurrent session refresh is still in progress" },
      { status: 503 },
    )
  }
}

const platformFetch: typeof fetch = (input, init) => fetch(input, init)

export function supabaseFetchOptions() {
  return {
    global: {
      fetch: withRefreshConflictRetry(isReadOnlyPreview() ? previewSafeFetch : platformFetch),
    },
  }
}
