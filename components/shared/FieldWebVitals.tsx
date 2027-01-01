"use client"

import { useCallback, useEffect } from "react"
import { usePathname } from "next/navigation"
import { allowsAnalytics } from "@/lib/browser-preferences"
import { useReportWebVitals } from "next/web-vitals"

type MetricName = "LCP" | "INP" | "CLS" | "FCP" | "TTFB"
type RouteGroup = "home" | "catalog" | "search" | "listing" | "other"
type DeviceClass = "phone" | "tablet" | "desktop"
type Orientation = "portrait" | "landscape"

function classifyRoute(pathname: string, search: string): RouteGroup {
  if (pathname === "/") return "home"
  if (pathname.startsWith("/listing/")) return "listing"
  if (pathname === "/catalog" || pathname.startsWith("/catalog/")) {
    const params = new URLSearchParams(search)
    const query = String(params.get("q") ?? "").trim()
    return query ? "search" : "catalog"
  }
  return "other"
}


function getViewportContext() {
  const viewportWidth = Math.max(1, Math.round(window.visualViewport?.width ?? window.innerWidth))
  const viewportHeight = Math.max(1, Math.round(window.visualViewport?.height ?? window.innerHeight))
  const shortestSide = Math.min(viewportWidth, viewportHeight)
  const deviceClass: DeviceClass =
    shortestSide <= 767 ? "phone" : shortestSide <= 1024 ? "tablet" : "desktop"
  const orientation: Orientation = viewportWidth > viewportHeight ? "landscape" : "portrait"

  return { deviceClass, viewportWidth, viewportHeight, orientation }
}

function sendMetric(payload: {
  metricName: MetricName
  metricValue: number
  metricRating?: string
  routeGroup: RouteGroup
  pathname: string
  deviceClass: DeviceClass
  viewportWidth: number
  viewportHeight: number
  orientation: Orientation
}) {
  const body = JSON.stringify(payload)

  if ("sendBeacon" in navigator) {
    const blob = new Blob([body], { type: "application/json" })
    if (navigator.sendBeacon("/api/web-vitals", blob)) return
  }

  void fetch("/api/web-vitals", {
    method: "POST",
    body,
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    keepalive: true,
    cache: "no-store",
  }).catch(() => undefined)
}

// CLS and INP cover the whole document, including soft navigations inside the
// app, so the page that is open when they are reported is not necessarily the
// page where the shift or slow interaction happened. Track which page was open
// from when, and attribute those metrics by the time of their worst entry.
// Load metrics (LCP, FCP, TTFB) always belong to the landing page.
type PageSpan = { path: string | null; start: number }

function currentPath() {
  return `${window.location.pathname || "/"}${window.location.search}`
}

function readLandingPath() {
  try {
    const entry = performance.getEntriesByType("navigation")[0]
    if (entry?.name) {
      const url = new URL(entry.name)
      return `${url.pathname || "/"}${url.search}`
    }
  } catch {
    // Older browsers: fall back to the address at module load.
  }
  return currentPath()
}

const landingPath = typeof window !== "undefined" ? readLandingPath() : "/"
let pageSpans: PageSpan[] = [{ path: landingPath, start: 0 }]
let trackingStarted = false

export function trackPageView(path: string, now: number) {
  if (!trackingStarted) {
    trackingStarted = true
    // Mounted after soft navigations (e.g. consent given later): the pages
    // between landing and now are unknown, so that time is not attributed.
    if (path !== landingPath) pageSpans = [{ path: null, start: 0 }, { path, start: now }]
    return
  }
  if (pageSpans[pageSpans.length - 1]?.path === path) return
  pageSpans.push({ path, start: now })
  if (pageSpans.length > 100) pageSpans.splice(1, pageSpans.length - 100)
}

type MetricLike = { name: string; value: number; entries?: ReadonlyArray<{ startTime?: number; value?: number }> }

export function resolveMetricPath(metric: MetricLike): string | null {
  if (metric.name !== "CLS" && metric.name !== "INP") return landingPath
  if (metric.name === "CLS" && metric.value === 0) return landingPath
  const entries = metric.entries ?? []
  const worst =
    metric.name === "CLS"
      ? entries.reduce<(typeof entries)[number] | undefined>((max, entry) => (!max || (entry.value ?? 0) > (max.value ?? 0) ? entry : max), undefined)
      : entries[entries.length - 1]
  const at = worst?.startTime
  if (typeof at !== "number" || !Number.isFinite(at)) return pageSpans.length === 1 ? pageSpans[0].path : null
  let path: string | null = null
  for (const span of pageSpans) if (span.start <= at) path = span.path
  return path
}

// Module lifetime survives consent component remounts; bounded per document.
const submittedMetrics = new Map<string, string>()

// Each sampled page view writes up to five rows to Postgres. On the free-tier
// database that write load counted against the Disk IO budget, so only one in
// five documents reports. Percentiles stay representative; row counts are 1/5.
export const WEB_VITALS_SAMPLE_RATE = 0.2
const documentSampled = typeof window !== "undefined" && Math.random() < WEB_VITALS_SAMPLE_RATE

export default function FieldWebVitals() {
  const report = useCallback<Parameters<typeof useReportWebVitals>[0]>((metric) => {
    if (!documentSampled || navigator.webdriver || !allowsAnalytics()) return
    if (!["LCP", "INP", "CLS", "FCP", "TTFB"].includes(metric.name)) return

    const metricPath = resolveMetricPath(metric)
    if (!metricPath) return
    const queryStart = metricPath.indexOf("?")
    const pathname = queryStart === -1 ? metricPath : metricPath.slice(0, queryStart) || "/"
    const routeGroup = classifyRoute(pathname, queryStart === -1 ? "" : metricPath.slice(queryStart))

    if (!["home", "catalog", "search", "listing"].includes(routeGroup)) return

    if (!Number.isFinite(metric.value) || metric.value < 0) return
    const key = `${metric.name}:${metric.id}`
    const signature = `${metric.value}:${metric.rating}`
    if (submittedMetrics.get(key) === signature) return
    submittedMetrics.set(key, signature)
    if (submittedMetrics.size > 1000) submittedMetrics.delete(submittedMetrics.keys().next().value!)

    const viewport = getViewportContext()

    sendMetric({
      metricName: metric.name as MetricName,
      metricValue: metric.value,
      metricRating: metric.rating,
      routeGroup,
      pathname,
      ...viewport,
    })
  }, [])
  const routerPathname = usePathname()
  useEffect(() => {
    trackPageView(currentPath(), performance.now())
  }, [routerPathname])
  useReportWebVitals(report)

  return null
}
