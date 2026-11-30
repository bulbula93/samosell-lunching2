import type { Metadata, Viewport } from "next"
import { Suspense } from "react"
import SiteFooter from "@/components/layout/SiteFooter"
import PwaRuntime from "@/components/pwa/PwaRuntime"
import PwaInstallPrompt from "@/components/pwa/PwaInstallPrompt"
import GrowthInstrumentation from "@/components/growth/GrowthInstrumentation"
import ClientInstrumentation from "@/components/shared/ClientInstrumentation"
import GlobalNavigationProgress from "@/components/shared/GlobalNavigationProgress"
import BrowserConsentPanel from "@/components/privacy/BrowserConsentPanel"
import OptionalAnalytics from "@/components/privacy/OptionalAnalytics"
import { absoluteUrl, getSiteUrl, GOOGLE_SITE_VERIFICATION } from "@/lib/seo"
import { SITE_DESCRIPTION_KA, SITE_NAME } from "@/lib/site"
import LocaleSwitch from "@/components/i18n/LocaleSwitch"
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
    // Set in Vercel once the site is added to Yandex Webmaster (no code change needed).
    ...(process.env.YANDEX_SITE_VERIFICATION ? { yandex: process.env.YANDEX_SITE_VERIFICATION } : {}),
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
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION_KA,
    url: getSiteUrl(),
    images: [{ url: absoluteUrl("/og-cover.png") }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION_KA,
    images: [absoluteUrl("/og-cover.png")],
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
          <LocaleSwitch ka="მთავარ კონტენტზე გადასვლა" ru="Перейти к основному содержимому" />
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
          <LocaleSwitch ka={<SiteFooter locale="ka" />} ru={<SiteFooter locale="ru" />} />
        </div>
      </body>
    </html>
  )
}
