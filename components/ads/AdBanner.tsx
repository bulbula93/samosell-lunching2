import Image from "next/image"
import SmartImage from "@/components/shared/SmartImage"
import AdImpressionTracker from "@/components/ads/AdImpressionTracker"
import {
  ADVERTISE_WITH_US_HREF,
  getAdClickHref,
  getSafeAdImage,
  isExternalAdTarget,
  normalizeAdTargetUrl,
  type AdRecord,
} from "@/lib/ads"

/**
 * SamoSell's own home banners, in the same sunlit-room style as the home hero:
 * the right side is a crop of a brand scene (each campaign its own part of the
 * room), its left edge fades into the text side, and one phone (cut out of the
 * original artwork) stands in the scene. Partner and paid ads keep their image.
 */
type HouseAdTheme = {
  scene: string
  /** Scene width as % of the panel, and which part of it shows (0 = left/top, 100 = right/bottom). */
  zoom: number; x: number; y: number
  phone: string
  /** Phone centre as % of the panel width. */
  phoneX: number
}
const HOUSE_AD_THEMES: Record<string, HouseAdTheme> = {
  "/ads/house/stores.webp": { scene: "/brand/samosell-ad-bg.jpg", zoom: 135, x: 100, y: 72, phone: "/ads/house/stores-phones.webp", phoneX: 38 },
  "/ads/house/sell-free.webp": { scene: "/brand/samosell-hero-bg.jpg", zoom: 150, x: 20, y: 55, phone: "/ads/house/sell-free-phones.webp", phoneX: 52 },
  "/ads/house/vip.webp": { scene: "/brand/samosell-hero-bg.jpg", zoom: 120, x: 100, y: 76, phone: "/ads/house/vip-phones.webp", phoneX: 30 },
}
const HOUSE_AD_CREAM = "#FAF0E7"

function HouseAdBanner({ ad, pagePath, theme, title, description, href, external }: {
  ad: AdRecord; pagePath: string; theme: HouseAdTheme
  title: string; description: string; href: string; external: boolean
}) {
  return (
    <article className="relative overflow-hidden rounded-3xl border border-[#ecdccd] sm:h-44" style={{ backgroundColor: HOUSE_AD_CREAM }}>
      <AdImpressionTracker adId={ad.id} placementKey={ad.placement_key} pagePath={pagePath} />
      <div className="relative z-10 flex min-w-0 flex-col justify-center px-5 py-4 sm:h-full sm:w-[46%] sm:px-7">
        <span className="w-fit rounded-full border border-brand/15 bg-white/85 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-brand">
          რეკლამა
        </span>
        <h2 className="mt-2 text-lg font-black leading-tight tracking-[-0.025em] text-[#172321] sm:text-xl">{title}</h2>
        <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-text-soft sm:line-clamp-1">{description}</p>
        <a
          href={href}
          target={external ? "_blank" : undefined}
          rel="sponsored noopener noreferrer"
          className="mt-3 inline-flex min-h-10 w-fit items-center justify-center rounded-xl bg-brand px-4 text-sm font-black text-white transition hover:bg-[#064c47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          შეთავაზების ნახვა
        </a>
      </div>

      <div aria-hidden="true" className="relative h-40 overflow-hidden sm:absolute sm:inset-y-0 sm:right-0 sm:h-auto sm:w-[62%]">
        {/* Scene crop: a 16:9 layer `zoom`% wide, slid so the chosen part is in view. */}
        <div
          className="absolute aspect-[16/9]"
          style={{ width: `${theme.zoom}%`, left: `${theme.x}%`, top: `${theme.y}%`, transform: `translate(-${theme.x}%, -${theme.y}%)` }}
        >
          <Image src={theme.scene} alt="" fill sizes="(max-width: 640px) 140vw, 900px" className="object-cover" />
        </div>
        {/* Fade into the text side, like the hero. */}
        <div className="absolute inset-y-0 left-0 hidden w-[35%] sm:block" style={{ backgroundImage: `linear-gradient(to right, ${HOUSE_AD_CREAM}, transparent)` }} />
        <div className="absolute inset-x-0 top-0 h-10 sm:hidden" style={{ backgroundImage: `linear-gradient(to bottom, ${HOUSE_AD_CREAM}, transparent)` }} />
        {/* The phone stands in the scene and is clipped by the card's bottom edge. */}
        <div
          className="absolute top-4 aspect-[245/420] h-[115%] -translate-x-1/2 drop-shadow-[0_12px_18px_rgba(70,40,20,0.28)]"
          style={{ left: `${theme.phoneX}%` }}
        >
          <Image src={theme.phone} alt="" fill sizes="160px" className="object-contain object-top" />
        </div>
      </div>
    </article>
  )
}

export default function AdBanner({ ad, pagePath, variant = "compact" }: { ad: AdRecord; pagePath: string; variant?: "compact" | "wide" }) {
  const wide = variant === "wide"
  const image = getSafeAdImage(ad.image_url)
  const target = normalizeAdTargetUrl(ad.target_url)
  const external = isExternalAdTarget(target)
  const href = target ? getAdClickHref(ad, pagePath) : ADVERTISE_WITH_US_HREF
  const title = ad.title || ad.advertiser_name || "სპეციალური შეთავაზება"
  const description = ad.description || "აღმოაჩინე SamoSell-ის პარტნიორის შეთავაზება"
  const houseTheme = wide && ad.image_url ? HOUSE_AD_THEMES[ad.image_url] : undefined
  if (houseTheme) {
    return <HouseAdBanner ad={ad} pagePath={pagePath} theme={houseTheme} title={title} description={description} href={href} external={external} />
  }

  return (
    <article className={`relative grid overflow-hidden border border-[#dfd6c2] bg-[#faf5e9] ${wide ? "rounded-3xl sm:min-h-[9.5rem] sm:grid-cols-[minmax(0,1fr)_minmax(12rem,32%)]" : "min-h-[13rem] rounded-[1.75rem] shadow-[0_12px_34px_rgba(31,74,67,0.07)] sm:grid-cols-[minmax(0,1fr)_10rem]"}`}>
      <AdImpressionTracker adId={ad.id} placementKey={ad.placement_key} pagePath={pagePath} />
      <div className={`relative z-10 flex min-w-0 flex-col justify-center ${wide ? "px-5 py-4 sm:px-6" : "p-5 sm:p-6"}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-fit rounded-full border border-brand/15 bg-white/80 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-brand">
            რეკლამა
          </span>
          {ad.advertiser_name ? (
            <span className="truncate text-xs font-semibold text-text-soft">{ad.advertiser_name}</span>
          ) : null}
        </div>
        <h2 className={`font-black leading-tight tracking-[-0.025em] text-brand ${wide ? "mt-2 text-lg sm:text-xl" : "mt-3 text-xl sm:text-2xl"}`}>
          {title}
        </h2>
        <p className={`mt-1.5 text-sm leading-6 text-text-soft ${wide ? "line-clamp-2 sm:line-clamp-1" : "line-clamp-2"}`}>{description}</p>
        <a
          href={href}
          target={external ? "_blank" : undefined}
          rel="sponsored noopener noreferrer"
          className={`${wide ? "mt-3 min-h-10 px-4" : "mt-4 min-h-11 px-5"} inline-flex w-fit items-center justify-center rounded-xl bg-brand text-sm font-black text-white transition hover:bg-[#064c47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`}
        >
          შეთავაზების ნახვა
        </a>
      </div>

      {image && wide ? (
        // House banners put their subject on the right; anchor there and fade the
        // left edge into the card so the image's own backdrop doesn't read as a second card.
        <div className="relative h-28 sm:h-full">
          <SmartImage
            src={image}
            alt={title}
            wrapperClassName="h-full w-full"
            className="object-cover object-right"
            fallbackLabel=""
            loading="lazy"
            sizes="(max-width: 640px) 100vw, 32vw"
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 hidden w-1/3 bg-gradient-to-r from-[#faf5e9] to-transparent sm:block" />
        </div>
      ) : image ? (
        <SmartImage
          src={image}
          alt={title}
          wrapperClassName="h-40 w-full border-t border-[#dfd6c2] sm:h-full sm:border-l sm:border-t-0"
          className="object-cover"
          fallbackLabel=""
          loading="lazy"
          sizes={wide ? "(max-width: 640px) 100vw, 42vw" : "(max-width: 640px) 100vw, 160px"}
        />
      ) : (
        <div aria-hidden="true" className="relative hidden overflow-hidden border-l border-[#dfd6c2] bg-[radial-gradient(circle_at_30%_30%,rgba(158,227,218,0.9),transparent_36%),linear-gradient(145deg,#e8f4ef,#f4e7c7)] sm:block">
          <div className="absolute -right-8 top-4 h-24 w-24 rounded-full border border-brand/15" />
          <div className="absolute bottom-5 left-5 h-12 w-12 rounded-2xl bg-brand/90" />
        </div>
      )}
    </article>
  )
}
