import type { Metadata, Viewport } from "next"
import { Suspense } from "react"
import SiteFooter from "@/components/layout/SiteFooter"
import LocaleFooterGate from "@/components/layout/LocaleFooterGate"
import PwaRuntime from "@/components/pwa/PwaRuntime"
import PwaInstallPrompt from "@/components/pwa/PwaInstallPrompt"
import GrowthInstrumentation from "@/components/growth/GrowthInstrumentation"
import ClientInstrumentation from "@/components/shared/ClientInstrumentation"
import GlobalNavigationProgress from "@/components/shared/GlobalNavigationProgress"
import BrowserConsentPanel from "@/components/privacy/BrowserConsentPanel"
import OptionalAnalytics from "@/components/privacy/OptionalAnalytics"
import { getSiteUrl, GOOGLE_SITE_VERIFICATION } from "@/lib/seo"
import { DEFAULT_SHARE_IMAGE } from "@/lib/share-image"
import { SITE_DESCRIPTION_KA, SITE_NAME } from "@/lib/site"
import "./globals.css"

export const viewport: Viewport = {
  themeColor: "#075A53",
  colorScheme: "light",
  viewportFit: "cover",
}

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: SITE_NAME,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION_KA,
  applicationName: SITE_NAME,
  verification: {
    google: GOOGLE_SITE_VERIFICATION,
  },
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/favicon-96.png", type: "image/png", sizes: "96x96" },
      { url: "/icon.svg", type: "image/svg+xml", sizes: "any" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  // No site-wide canonical or og:url: Next.js copies these to every page that
  // does not set its own, which pointed /sell and others at the homepage.
  // Pages set them through buildPageMetadata (or their own builder).
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION_KA,
    images: [DEFAULT_SHARE_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION_KA,
    images: [DEFAULT_SHARE_IMAGE],
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ka" className="h-full antialiased">
      <body className="min-h-full bg-bg text-text">
        <a
          href="#main-content"
          className="fixed left-4 top-3 z-[120] -translate-y-20 rounded-xl bg-brand px-4 py-3 text-sm font-bold text-white shadow-lg transition focus:translate-y-0"
        >
          მთავარ კონტენტზე გადასვლა
        </a>
        <PwaRuntime />
        <PwaInstallPrompt />
        <BrowserConsentPanel />
        <OptionalAnalytics />
        <Suspense fallback={null}>
          <GlobalNavigationProgress />
        </Suspense>
        <Suspense fallback={null}>
          <ClientInstrumentation />
        </Suspense>
        <Suspense fallback={null}><GrowthInstrumentation /></Suspense>
        <div className="flex min-h-screen flex-col">
          <div id="main-content" className="min-h-[100svh] flex-1" tabIndex={-1}>{children}</div>
          <LocaleFooterGate><SiteFooter /></LocaleFooterGate>
        </div>
      </body>
    </html>
  )
}
