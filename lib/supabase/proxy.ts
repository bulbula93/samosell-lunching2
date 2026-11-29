import { supabaseFetchOptions } from "@/lib/supabase/auth-refresh-fetch"
import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import { getSafeAuthRedirectPath } from "@/lib/auth-redirect"
import { getPublicEnv } from "@/lib/env"
import { withQueryTimeoutResult } from "@/lib/supabase/query-timeout"

const LISTING_PATH_PATTERN = /^\/listing\/([^/]+)$/
const LISTING_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i
const PROXY_VISIBLE_LISTING_STATUSES = new Set(["active", "reserved", "sold"])

export function getListingSlugFromPathname(pathname: string) {
  const match = pathname.match(LISTING_PATH_PATTERN)
  if (!match) return null

  try {
    return decodeURIComponent(match[1])
  } catch {
    return ""
  }
}

export function canServeListingFromProxy(
  listing: { status?: string | null } | null,
) {
  return Boolean(
    listing && PROXY_VISIBLE_LISTING_STATUSES.has(String(listing.status ?? "")),
  )
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })
  const pathname = request.nextUrl.pathname
  // The homepage HTML is public for every visitor. Its no-store personalization
  // endpoint refreshes the session; setting auth cookies here would bypass CDN.
  // POST server actions still perform the normal session refresh below.
  if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) return supabaseResponse
  const hasSupabaseAuthCookie = request.cookies
    .getAll()
    .some(({ name }) => name.startsWith("sb-") && name.includes("-auth-token"))
  const needsAuthCheck =
    hasSupabaseAuthCookie ||
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/admin")
  const listingSlug = getListingSlugFromPathname(pathname)
  // Guest pages/API handlers do not need a second SDK instance in Proxy.
  // Route handlers/layouts still authorize their own operations.
  if (!needsAuthCheck && listingSlug === null) return supabaseResponse

  const env = getPublicEnv()
  const supabase = createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    ...supabaseFetchOptions(),
    cookies: {
      getAll() { return request.cookies.getAll() },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options))
      },
    },
  })
  let claimsData: Awaited<ReturnType<typeof supabase.auth.getClaims>>["data"] | null = null
  let claimsCheckFailed = false

  if (needsAuthCheck) {
    try {
      const claimsResult = await supabase.auth.getClaims()
      claimsData = claimsResult.data
      claimsCheckFailed = Boolean(claimsResult.error)
    } catch (error) {
      claimsCheckFailed = true
      console.warn("[auth proxy] claims refresh failed; deferring auth enforcement to route layout", {
        pathname,
        message: error instanceof Error ? error.message : "unknown_error",
      })
    }
  }

  if (listingSlug !== null) {
    const listingResponse = listingSlug.length <= 160 && LISTING_SLUG_PATTERN.test(listingSlug)
      ? await withQueryTimeoutResult((signal) => supabase
          .from("listings_catalog")
          .select("id, status")
          .eq("slug", listingSlug)
          .abortSignal(signal)
          .maybeSingle(), 5000)
      : { data: null, error: null }

    if (!listingResponse.error && !canServeListingFromProxy(listingResponse.data)) {
      const notFoundUrl = request.nextUrl.clone()
      notFoundUrl.pathname = "/listing-not-found"
      notFoundUrl.search = ""

      const notFoundResponse = NextResponse.rewrite(notFoundUrl, { status: 404 })
      for (const cookie of supabaseResponse.cookies.getAll()) {
        notFoundResponse.cookies.set(cookie)
      }
      return notFoundResponse
    }
  }

  if (
    request.nextUrl.pathname.startsWith("/dashboard")
    && !claimsCheckFailed
    && !claimsData?.claims?.sub
  ) {
    const returnPath = getSafeAuthRedirectPath(
      `${request.nextUrl.pathname}${request.nextUrl.search}`,
      "/dashboard"
    )
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = "/login"
    loginUrl.search = ""
    loginUrl.searchParams.set("next", returnPath)

    const redirectResponse = NextResponse.redirect(loginUrl)
    for (const cookie of supabaseResponse.cookies.getAll()) {
      redirectResponse.cookies.set(cookie)
    }
    return redirectResponse
  }

  return supabaseResponse
}
