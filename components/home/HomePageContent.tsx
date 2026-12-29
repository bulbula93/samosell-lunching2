import Link from "next/link"
import AdCarousel from "@/components/ads/AdCarousel"
import AdSlotRow from "@/components/ads/AdSlotRow"
import HomeCollectionsSection from "@/components/home/HomeCollectionsSection"
import HomeHowItWorks from "@/components/home/HomeHowItWorks"
import HomeMarketplaceEmptyState from "@/components/home/HomeMarketplaceEmptyState"
import HomeMySizesSection from "@/components/home/HomeMySizesSection"
import HomeProductsSection from "@/components/home/HomeProductsSection"
import HomePromoBanner from "@/components/home/HomePromoBanner"
import HomeSearchHeroSection from "@/components/home/HomeSearchHeroSection"
import { HOME_VINTAGE_MIN_CARDS } from "@/lib/home-sections"
import { ka } from "@/lib/i18n/ka"
import type { PublicHomePageData } from "@/lib/home-page"
import type { AdRecord, AdsByPlacement } from "@/lib/ads"

export default function HomePageContent({data,heroAds=[],midAds={},catalogUnavailable=false}:{data:PublicHomePageData;heroAds?:AdRecord[];midAds?:AdsByPlacement;catalogUnavailable?:boolean}) {
 return <><HomeSearchHeroSection featuredItems={data.heroItems}/>{catalogUnavailable ? <section role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-4 text-center text-sm text-amber-900"><p>განცხადებების ნაწილი დროებით ვერ ჩაიტვირთა. შეგიძლიათ გახსნათ <Link href="/catalog" className="font-semibold underline underline-offset-4">კატალოგი</Link> ან განაახლოთ გვერდი მოგვიანებით.</p></section> : null}<AdCarousel ads={heroAds} pagePath="/"/>
 {data.vipItems.length > 0 ? <HomeProductsSection title="VIP განცხადებები" href="/catalog?vip=1&sort=vip" items={data.vipItems} favoriteIds={[]} layout="horizontal" promotionOnly/> : null}
 {!catalogUnavailable&&data.latestItems.length===0&&data.vipItems.length===0?<HomeMarketplaceEmptyState/>:null}
 {!catalogUnavailable?<HomeProductsSection title={ka.home.latest} href="/catalog?sort=latest" items={data.latestItems} favoriteIds={[]} mobileLimit={6}/>:null}
 <HomeMySizesSection/>
 {/* Mid-page slot: rendered only when sold (fetched with the ISR page, no extra request). */}{midAds.home_mid_left||midAds.home_mid_right?<AdSlotRow placementKeys={["home_mid_left","home_mid_right"]} pagePath="/" ads={midAds} className="mt-8 sm:mt-10"/>:null}
 {/* Only paid banners render here; the seller-facing banner offer lives in /dashboard/listings. */}<HomePromoBanner bannerItems={data.bannerItems}/>
 <HomeProductsSection title={ka.home.popular} description="შერჩეულია რჩეულებისა და ნახვების რაოდენობის მიხედვით" href="/catalog?sort=popular" items={data.popularItems} favoriteIds={[]} layout="rail"/>
 {data.affordableItems.length >= 4 ? <HomeProductsSection title={ka.home.affordable} description="ტანსაცმელი 100 ლარამდე" href="/catalog?sort=price_asc&max_price=99" items={data.affordableItems} favoriteIds={[]} layout="rail"/> : null}
 {data.vintageItems.length >= HOME_VINTAGE_MIN_CARDS ? <HomeProductsSection title={ka.home.vintage} href="/catalog/vintage" items={data.vintageItems} favoriteIds={[]} layout="rail"/> : null}
 <HomeCollectionsSection brands={data.popularBrands}/><HomeHowItWorks/></>
}
