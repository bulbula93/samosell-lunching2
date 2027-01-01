import { render, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

// The document lands on a listing page; later pages are soft navigations.
const mocks = vi.hoisted(() => {
  vi.spyOn(Math, "random").mockReturnValue(0)
  history.replaceState(null, "", "/listing/landing-item")
  return { hook: vi.fn(), pathname: vi.fn() }
})
vi.mock("next/web-vitals", () => ({ useReportWebVitals: mocks.hook }))
vi.mock("next/navigation", () => ({ usePathname: mocks.pathname }))
vi.mock("@/lib/browser-preferences", () => ({ allowsAnalytics: () => true }))

import FieldWebVitals, { resolveMetricPath, trackPageView } from "@/components/shared/FieldWebVitals"

const sendBeacon = vi.fn().mockReturnValue(true)
beforeEach(() => {
  sendBeacon.mockClear()
  Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: sendBeacon })
})
afterEach(cleanup)

async function sentPathnames() {
  const bodies = await Promise.all(sendBeacon.mock.calls.map(([, blob]) => (blob as Blob).text()))
  return bodies.map((body) => JSON.parse(body).pathname as string)
}

it("attributes CLS to the page that was open at its largest shift, and load metrics to the landing page", async () => {
  mocks.pathname.mockReturnValue("/listing/landing-item")
  const view = render(<FieldWebVitals />)
  // Soft navigation to the catalog at t=5000ms.
  history.replaceState(null, "", "/catalog/women")
  vi.spyOn(performance, "now").mockReturnValue(5000)
  mocks.pathname.mockReturnValue("/catalog/women")
  view.rerender(<FieldWebVitals />)

  const report = mocks.hook.mock.calls.at(-1)![0]
  report({ id: "cls-1", name: "CLS", value: 0.9, rating: "poor", delta: 0.9, navigationType: "navigate",
    entries: [{ startTime: 800, value: 0.05 }, { startTime: 6200, value: 0.85 }] })
  report({ id: "lcp-1", name: "LCP", value: 2100, rating: "good", delta: 2100, navigationType: "navigate", entries: [{ startTime: 2100 }] })
  report({ id: "cls-2", name: "CLS", value: 0.4, rating: "poor", delta: 0.4, navigationType: "navigate",
    entries: [{ startTime: 1200, value: 0.4 }] })

  expect(await sentPathnames()).toEqual(["/catalog/women", "/listing/landing-item", "/listing/landing-item"])
})

it("does not guess a page for a shift that happened before tracking could see it", () => {
  // CLS without entries after soft navigation cannot be attributed.
  expect(resolveMetricPath({ name: "CLS", value: 0.3, entries: [] })).toBeNull()
  // A zero CLS means nothing shifted anywhere; it stays with the landing page.
  expect(resolveMetricPath({ name: "CLS", value: 0, entries: [] })).toBe("/listing/landing-item")
  trackPageView("/catalog/women", 9000)
  expect(resolveMetricPath({ name: "INP", value: 300, entries: [{ startTime: 9500 }] })).toBe("/catalog/women")
})
