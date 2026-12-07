import { isReadOnlyPreview } from "@/lib/preview-read-only"
import { NextResponse, type NextRequest } from "next/server"
import { updateSession } from "@/lib/supabase/proxy"
import { categoryFromCatalogPath, getCatalogRedirectPath, legacyCatalogRedirect } from "@/lib/catalog-urls"

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl
  // This performance/SEO Preview reads Production's public data.
  // Registration's UI is reviewable; all auth requests and writes stay blocked.
  // Deny all API, admin, authenticated pages, callbacks, cron and mutations.
  if (isReadOnlyPreview()) {
    const publicPage =
      pathname === "/" ||
      pathname === "/sitemap.xml" ||
      pathname === "/robots.txt" ||
      pathname === "/opengraph-image" ||
      pathname === "/catalog" ||
      pathname === "/stores" ||
      pathname === "/stores/showcase" ||
      pathname === "/stores/hero-editor" ||
      pathname === "/stores/concepts" ||
      pathname === "/for-stores" ||
      pathname === "/login" ||
      pathname === "/register" ||
      pathname.startsWith("/catalog/") ||
      pathname.startsWith("/listing/") ||
      pathname.startsWith("/seller/") ||
      ["/contact", "/faq", "/links", "/ru", "/safety", "/sell-fast", "/vintage-georgia", "/sustainable-fashion", "/listing-not-found", "/catalog-not-found"].includes(pathname)
    if (!publicPage || !["GET", "HEAD"].includes(request.method)) {
      return NextResponse.json({ error: "preview_read_only" }, { status: 403 })
    }
  }
  if (isReadOnlyPreview() && (!["GET", "HEAD", "OPTIONS"].includes(request.method) || (pathname === "/auth/callback" && searchParams.has("code")) || (pathname === "/auth/confirm" && searchParams.has("token_hash")))) {
    return NextResponse.json({ error: "preview_read_only" }, { status: 403 })
  }
  if (request.method === "GET" || request.method === "HEAD") {
    const legacy = legacyCatalogRedirect(pathname)
    if (legacy) {
      const url = request.nextUrl.clone()
      url.pathname = legacy
      return NextResponse.redirect(url, 308)
    }
    const destination = getCatalogRedirectPath(pathname, searchParams)
    if (destination) return NextResponse.redirect(new URL(destination, request.url), 308)
    if (pathname.startsWith("/catalog/") && !categoryFromCatalogPath(pathname)) {
      // loading.tsx can otherwise commit a streamed 200 before notFound() runs.
      const url = request.nextUrl.clone()
      url.pathname = "/catalog-not-found"
      url.search = ""
      return NextResponse.rewrite(url, { status: 404 })
    }
  }
  return await updateSession(request)
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff|woff2|ttf|webmanifest|mp4|webm)$).*)",
  ],
}
