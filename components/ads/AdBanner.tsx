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
 * SamoSell's own home banners: one solid color per campaign and the phones
 * cut out of the original artwork (public/ads/house/*-phones.webp), so no
 * blurred backdrop competes with the card. Partner and paid ads keep their image.
 */
type HouseAdTheme = { card: string; title: string; badge: string; phones: string; blob: string; ring: string; dot: string }
const HOUSE_AD_THEMES: Record<string, HouseAdTheme> = {
  "/ads/house/stores.webp": { card: "bg-[#E1F5EE] border-[#bfe6d7]", title: "text-[#085041]", badge: "border-[#085041]/15", phones: "/ads/house/stores-phones.webp", blob: "#9FE1CB", ring: "#5DCAA5", dot: "#1D9E75" },
  "/ads/house/sell-free.webp": { card: "bg-[#FAECE7] border-[#f1d3c8]", title: "text-[#712B13]", badge: "border-[#712B13]/15", phones: "/ads/house/sell-free-phones.webp", blob: "#F5C4B3", ring: "#F0997B", dot: "#D85A30" },
  "/ads/house/vip.webp": { card: "bg-[#FAEEDA] border-[#f0dcb5]", title: "text-[#633806]", badge: "border-[#633806]/15", phones: "/ads/house/vip-phones.webp", blob: "#FAC775", ring: "#EF9F27", dot: "#BA7517" },
}

function HouseAdBanner({ ad, pagePath, theme, title, description, href, external }: {
  ad: AdRecord; pagePath: string; theme: HouseAdTheme
  title: string; description: string; href: string; external: boolean
}) {
  return (
    <article className={`relative grid overflow-hidden rounded-3xl border sm:min-h-[9.5rem] sm:grid-cols-[minmax(0,1fr)_minmax(13rem,30%)] ${theme.card}`}>
      <AdImpressionTracker adId={ad.id} placementKey={ad.placement_key} pagePath={pagePath} />
      {/* Decoration: a dot field fading in from the right, a soft disc and a thin ring behind the phone. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-y-0 right-0 w-2/3 opacity-30 [mask-image:linear-gradient(to_left,black,transparent)]"
          style={{ backgroundImage: `radial-gradient(${theme.dot} 1.3px, transparent 1.6px)`, backgroundSize: "16px 16px" }}
        />
        <div className="absolute -bottom-24 right-[4%] h-64 w-64 rounded-full opacity-70 sm:-bottom-28 sm:right-[7%] sm:h-72 sm:w-72" style={{ backgroundColor: theme.blob }} />
        <div className="absolute -top-16 right-[22%] hidden h-40 w-40 rounded-full border-2 opacity-60 sm:block" style={{ borderColor: theme.ring }} />
        <div className="absolute bottom-5 right-[3%] hidden h-3 w-3 rounded-full sm:block" style={{ backgroundColor: theme.ring }} />
      </div>
      <div className="relative z-10 flex min-w-0 flex-col justify-center px-5 py-4 sm:px-7">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`w-fit rounded-full border bg-white/80 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] ${theme.badge} ${theme.title}`}>
            რეკლამა
          </span>
        </div>
        <h2 className={`mt-2 text-lg font-black leading-tight tracking-[-0.025em] sm:text-xl ${theme.title}`}>{title}</h2>
        <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-[#4a4a44] sm:line-clamp-1">{description}</p>
        <a
          href={href}
          target={external ? "_blank" : undefined}
          rel="sponsored noopener noreferrer"
          className="mt-3 inline-flex min-h-10 w-fit items-center justify-center rounded-xl bg-brand px-4 text-sm font-black text-white transition hover:bg-[#064c47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          შეთავაზების ნახვა
        </a>
      </div>
      {/* Phones rise from the bottom edge and are clipped by the card. */}
      <div aria-hidden="true" className="relative z-10 h-32 sm:h-auto">
        <Image
          src={theme.phones}
          alt=""
          fill
          sizes="(max-width: 640px) 60vw, 280px"
          className="!top-4 !h-[115%] object-contain object-top sm:!top-5 sm:!h-[120%]"
        />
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
