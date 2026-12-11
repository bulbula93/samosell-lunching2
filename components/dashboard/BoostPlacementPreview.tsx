import HomePromoBanner from "@/components/home/HomePromoBanner"
import HomeSearchHeroSection from "@/components/home/HomeSearchHeroSection"
import MarketplaceProductCard from "@/components/listings/MarketplaceProductCard"
import type { CatalogListing } from "@/types/marketplace"

const PREVIEW_DAYS_MS = 7 * 24 * 60 * 60 * 1000

/** The listing as it would look with only this package active (other promotions cleared). */
export function previewListingForPlacement(item: CatalogListing, placement: string | null | undefined, now = Date.now()): CatalogListing {
  const until = new Date(now + PREVIEW_DAYS_MS).toISOString()
  const base: CatalogListing = {
    ...item,
    status: "active",
    is_vip: false, is_promoted: false, is_featured: false, is_home_banner: false,
    vip_until: null, promoted_until: null, featured_until: null, home_banner_until: null,
  }
  switch (placement) {
    case "vip": return { ...base, is_vip: true, vip_until: until }
    case "promoted": return { ...base, is_promoted: true, promoted_until: until }
    case "combo": return { ...base, is_vip: true, is_promoted: true, is_featured: true, vip_until: until, promoted_until: until, featured_until: until }
    case "banner_home": return { ...base, is_home_banner: true, home_banner_until: until }
    default: return base
  }
}

function GhostCard() {
  return (
    <div aria-hidden="true" className="flex min-w-0 flex-col overflow-hidden rounded-[1.4rem] border border-line/70 bg-white/70 p-2.5">
      <div className="aspect-[4/5] rounded-[1.05rem] bg-surface-alt" />
      <div className="mt-3 h-3 w-3/4 rounded-full bg-surface-alt" />
      <div className="mt-2 h-3 w-1/3 rounded-full bg-surface-alt" />
      <div className="mt-3 h-6 w-1/2 rounded-full bg-surface-alt" />
    </div>
  )
}

function Card({ item }: { item: CatalogListing }) {
  return (
    <div className="relative min-w-0 rounded-[1.6rem] ring-2 ring-accent ring-offset-2 ring-offset-bg">
      <MarketplaceProductCard item={item} showFavorite={false} imageLoading="eager" />
    </div>
  )
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="px-5 pt-5 text-sm leading-6 text-text-soft sm:px-6">{children}</p>
}

/**
 * Server-rendered preview of a boost package, built from the real site
 * components. Everything is inert: no links, forms or tracking fire.
 */
export default function BoostPlacementPreview({ placement, item }: { placement: string | null | undefined; item: CatalogListing }) {
  const preview = previewListingForPlacement(item, placement)

  if (placement === "banner_home") {
    return (
      <div data-boost-preview="banner_home">
        <Note>მთავარ გვერდზე, „ახალი განცხადებების“ შემდეგ — დიდი ბანერი შენი განცხადების ფოტოთი.</Note>
        <div inert className="pointer-events-none select-none"><HomePromoBanner bannerItems={[preview]} /></div>
      </div>
    )
  }

  if (placement === "combo") {
    return (
      <div data-boost-preview="combo">
        <Note>მთავარი გვერდის თავში, Hero-ს კარუსელში (ერთ-ერთი VIP MAX განცხადება) და VIP MAX ბეჯი ბარათზე — კატალოგშიც ზედა პოზიციით.</Note>
        <div inert className="pointer-events-none select-none">
          <HomeSearchHeroSection featuredItems={[preview]} />
          <div className="grid grid-cols-2 gap-3 px-5 pb-6 sm:grid-cols-4 sm:px-6">
            <Card item={preview} />
            <GhostCard />
            <GhostCard />
            <div className="hidden sm:block"><GhostCard /></div>
          </div>
        </div>
      </div>
    )
  }

  if (placement === "promoted") {
    return (
      <div data-boost-preview="promoted">
        <Note>კატალოგსა და შესაბამის კატეგორიაში — TOP მონიშვნით, ჩვეულებრივ განცხადებებზე მაღლა.</Note>
        <div inert className="pointer-events-none select-none px-5 pb-6 pt-4 sm:px-6">
          <h3 className="text-2xl font-black text-brand">კატალოგი</h3>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card item={preview} />
            <GhostCard />
            <GhostCard />
            <div className="hidden sm:block"><GhostCard /></div>
          </div>
        </div>
      </div>
    )
  }

  if (placement === "vip") {
    return (
      <div data-boost-preview="vip">
        <Note>მთავარ გვერდზე „VIP განცხადებების“ რიგში და VIP ფილტრში — VIP ბეჯით.</Note>
        <div inert className="pointer-events-none select-none px-5 pb-6 pt-4 sm:px-6">
          <h3 className="text-2xl font-black text-brand">VIP განცხადებები</h3>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card item={preview} />
            <GhostCard />
            <GhostCard />
            <div className="hidden sm:block"><GhostCard /></div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="px-5 py-6 sm:px-6">
      <div inert className="pointer-events-none max-w-xs select-none"><Card item={preview} /></div>
    </div>
  )
}
