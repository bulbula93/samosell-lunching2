"use client"

import Script from "next/script"
import { usePathname } from "next/navigation"
import { useEffect } from "react"
import { useBrowserConsent } from "@/components/privacy/useBrowserConsent"
import { reportClientError } from "@/lib/report-client-error"
import { allowsAnalytics } from "@/lib/browser-preferences"

const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
const plausibleDomain = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN

export default function ClientInstrumentation() {
  const pathname = usePathname()
  const consent = useBrowserConsent()

  useEffect(() => {
    if (!allowsAnalytics()) return
    const search = typeof window !== "undefined" ? window.location.search : ""
    const path = `${pathname}${search}`

    if (typeof window !== "undefined") {
      const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag
      if (gaId && typeof gtag === "function") {
        gtag("config", gaId, { page_path: path })
      }

      const plausible = (window as Window & { plausible?: (event: string, options?: Record<string, unknown>) => void }).plausible
      if (plausibleDomain && typeof plausible === "function") {
        plausible("pageview", { props: { path } })
      }
    }
  }, [pathname, consent?.analytics])

  useEffect(() => {
    function onError(event: ErrorEvent) {
      reportClientError("error", event.message, { source: event.filename, line: event.lineno, column: event.colno })
    }

    function onUnhandledRejection(event: PromiseRejectionEvent) {
      reportClientError("unhandledrejection", event.reason)
    }

    window.addEventListener("error", onError)
    window.addEventListener("unhandledrejection", onUnhandledRejection)
    return () => {
      window.removeEventListener("error", onError)
      window.removeEventListener("unhandledrejection", onUnhandledRejection)
    }
  }, [])

  return (
    <>
      {consent?.analytics && gaId ? (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
          <Script id="ga-init" strategy="afterInteractive">
            {`window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} window.gtag = gtag; gtag('js', new Date()); gtag('config', '${gaId}', { send_page_view: false });`}
          </Script>
        </>
      ) : null}
      {consent?.analytics && plausibleDomain ? <Script defer data-domain={plausibleDomain} src="https://plausible.io/js/script.js" strategy="afterInteractive" /> : null}
    </>
  )
}
