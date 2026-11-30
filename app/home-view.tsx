import { Suspense } from "react"
import HomePageContent from "@/components/home/HomePageContent"
import { HomePersonalizationProvider } from "@/components/home/HomePersonalizationProvider"
import HomeSiteHeader from "@/components/home/HomeSiteHeader"
import { getMarketplaceNavigationItems } from "@/components/layout/SiteHeader"
import { getActiveAdRotation } from "@/lib/ad-data"
import { getPublicHomePageData } from "@/lib/home-page"
import type { Locale } from "@/lib/i18n/config"
import { setRequestLocale } from "@/lib/i18n/server"
import { buildHomeStructuredData, serializeJsonLd } from "@/lib/seo"

/** Shared by / and /ru. Both routes are ISR pages with the same data reads. */
export default async function HomeView({ locale }: { locale: Locale }) {
  setRequestLocale(locale)
  // Fail regeneration on a catalog outage: ISR retains the last good page.
  const [data, heroAds, navigation] = await Promise.all([
    getPublicHomePageData(),
    getActiveAdRotation(["home_hero_left", "home_hero_right"]),
    getMarketplaceNavigationItems(),
  ])
  const structuredData = buildHomeStructuredData(locale)

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}
      />
      <HomePersonalizationProvider>
        <Suspense fallback={<div className="h-[72px] border-b border-line bg-white" aria-hidden="true" />}><HomeSiteHeader items={navigation} /></Suspense>
        <main className="min-h-screen bg-bg text-text">
          <HomePageContent data={data} heroAds={heroAds} />
        </main>
      </HomePersonalizationProvider>
    </>
  )
}
