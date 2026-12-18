import PromotionExpiry from "@/components/shared/PromotionExpiry"
import Link from "next/link"
import FavoriteToggleForm from "@/components/favorites/FavoriteToggleForm"
import Avatar from "@/components/shared/Avatar"
import SmartImage from "@/components/shared/SmartImage"
import { ka } from "@/lib/i18n/ka"
import { conditionLabel, listingPriceLabel } from "@/lib/listings"
import { searchListingHref } from "@/lib/search-analytics"
import type { CatalogListing } from "@/types/marketplace"

const SHOW_SELLER_VERIFICATION_BADGE = false

type MarketplaceProductCardProps = {
  item: CatalogListing
  currentPath?: string
  isFavorited?: boolean
  homeGrid?: boolean
  showFavorite?: boolean
  searchId?: string | null
  imageLoading?: "eager" | "lazy"
}

function statusLabel(status?: string | null) {
  if (status === "reserved") return ka.product.reserved
  if (status === "sold") return ka.product.sold
  return ""
}

function promotionLabel(item: CatalogListing) {
  if (item.is_featured) return "VIP MAX"
  if (item.is_promoted) return "TOP"
  if (item.is_vip) return ka.product.vip
  return ""
}

function promotionClass(item: CatalogListing) {
  if (item.is_featured) return "bg-accent text-brand"
  if (item.is_promoted) return "bg-brand text-white"
  return "bg-[#fff4df] text-brand"
}

function LocationIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-none stroke-current" strokeWidth="1.8">
      <path d="M12 21s6-5.1 6-11a6 6 0 1 0-12 0c0 5.9 6 11 6 11Z" />
      <circle cx="12" cy="10" r="2" />
    </svg>
  )
}

function SellerArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 fill-none stroke-current"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}

export default function MarketplaceProductCard({
  item,
  currentPath = "/catalog",
  isFavorited = false,
  homeGrid = false,
  showFavorite = true,
  searchId = null,
  imageLoading = "lazy",
}: MarketplaceProductCardProps) {
  const unavailable = item.status === "reserved" || item.status === "sold"
  const statusBadge = statusLabel(item.status)
  const promotionBadge = !statusBadge ? promotionLabel(item) : ""
  const sellerLabel = item.seller_full_name || item.seller_username || "გამყიდველი"
  const isStore = item.seller_type === "store"
  const sellerAvatar = isStore
    ? item.seller_store_logo_url || item.seller_avatar_url
    : item.seller_avatar_url
  const sellerHref = item.seller_username
    ? `/seller/${encodeURIComponent(item.seller_username)}`
    : null
  const listingHref = searchListingHref(item.slug, searchId)
  const priceLabel = listingPriceLabel(item.price, item.currency, item.sale_type)
  const isGift = item.sale_type === "gift"
  // Hide the location chip entirely when the seller didn't set a city.
  const locationLabel = item.city?.trim() || null
  const sizeLabel = item.size_label?.trim() || ""

  const sellerIdentity = (
    <>
      <Avatar
        src={sellerAvatar}
        alt={sellerLabel}
        fallbackText={sellerLabel}
        sizeClassName="h-7 w-7"
        textClassName="text-[10px]"
        className="shrink-0 border border-line/80 shadow-none ring-0"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold leading-4 text-text">{sellerLabel}</span>
        {isStore ? (
          <span className="mt-0.5 block w-fit whitespace-nowrap rounded-full border border-[#9AD6C5] bg-[#DDF6EE] px-1.5 py-px text-[11px] font-bold leading-[14px] text-[#074D42]">მაღაზია</span>
        ) : null}
      </span>
      {SHOW_SELLER_VERIFICATION_BADGE && item.seller_is_verified ? (
        <span
          title="დადასტურებული გამყიდველი"
          aria-label="დადასტურებული გამყიდველი"
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-black text-white"
        >
          ✓
        </span>
      ) : null}
    </>
  )

  return (
    <article className={homeGrid ? "group relative flex h-full min-w-0 flex-col bg-white" : "group relative flex h-full min-w-0 flex-col rounded-[20px] border border-line bg-white p-2 shadow-[0_7px_22px_rgba(7,63,59,0.045)] transition duration-300 hover:-translate-y-0.5 hover:border-brand/25 hover:shadow-[0_16px_36px_rgba(7,63,59,0.09)] sm:rounded-[22px] sm:p-2.5 [contain-intrinsic-size:auto_340px] [content-visibility:auto]"}>
      <Link
        data-catalog-open=""
        href={listingHref}
        prefetch={false}
        aria-label={`${item.title} — ${priceLabel}`}
        className="absolute inset-0 z-10 rounded-[20px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 sm:rounded-[22px]"
      >
        <span className="sr-only">{item.title}</span>
      </Link>

      <div className="relative aspect-[4/5] overflow-hidden rounded-[15px] bg-[#f1f2ef] sm:rounded-[16px]">
        <SmartImage
          src={item.cover_image_url}
          alt={item.title}
          wrapperClassName="h-full w-full"
          className={`transition duration-300 group-hover:scale-[1.025] ${unavailable ? "grayscale-[30%]" : ""}`}
          fit="auto"
          frameAspect={4 / 5}
          backdrop
          fallbackLabel={ka.product.imageUnavailable}
          loading={imageLoading}
          sizes={homeGrid ? "(max-width: 639px) 50vw, (max-width: 1023px) 33vw, (max-width: 1439px) 25vw, 330px" : "(max-width: 480px) 50vw, (max-width: 768px) 33vw, (max-width: 1280px) 25vw, 20vw"}
        />

        {(isGift || statusBadge || promotionBadge) ? (
          <div className="pointer-events-none absolute left-2 top-2 z-20 flex max-w-[calc(100%-3.5rem)] flex-wrap gap-1.5 sm:left-2.5 sm:top-2.5">
            {isGift ? (
              <span className="inline-flex min-h-7 items-center rounded-full border border-[#ffd5b2] bg-[#fff7ed]/95 px-2.5 py-1 text-[11px] font-black text-[#d85f0e] shadow-sm backdrop-blur">
                🎁 ჩუქება
              </span>
            ) : null}
            {statusBadge || promotionBadge ? (
              <PromotionExpiry until={statusBadge ? "9999-01-01T00:00:00Z" : item.is_featured ? item.featured_until : item.is_promoted ? item.promoted_until : item.vip_until}>
              <span
                className={`inline-flex min-h-7 items-center rounded-full px-2.5 py-1 text-[11px] font-black shadow-sm backdrop-blur ${
                  statusBadge ? "bg-text text-white" : promotionClass(item)
                }`}
              >
                {statusBadge || promotionBadge}
              </span>
              </PromotionExpiry>
            ) : null}
          </div>
        ) : null}

        {showFavorite && !unavailable ? (
          <div className={homeGrid ? "absolute right-2 top-2 z-30" : "absolute bottom-2 right-2 z-30 sm:bottom-2.5 sm:right-2.5"}>
            <FavoriteToggleForm
              listingId={item.id}
              listingSlug={item.slug}
              nextPath={currentPath}
              isFavorited={isFavorited}
              searchId={searchId}
              compact
              className={homeGrid ? "min-h-11 min-w-11 border-transparent! shadow-sm" : "shadow-[0_6px_18px_rgba(7,63,59,0.14)]"}
            />
          </div>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col px-1 pb-1 pt-2.5 sm:pt-3">
        <h3 className={homeGrid ? "truncate text-sm font-medium text-text-soft" : "line-clamp-2 min-h-10 text-[13px] font-bold leading-5 text-text transition group-hover:text-brand sm:text-sm"}>
          {item.title}
        </h3>

        <div className={`${homeGrid ? "order-first mb-1" : "mt-1.5"} flex items-center gap-1.5 text-[17px] font-black leading-6 sm:text-lg ${isGift ? "text-[#e96b10]" : "text-brand"}`}>
          {isGift ? <span aria-hidden="true" className="text-[15px]">🎁</span> : null}
          <span>{priceLabel}</span>
        </div>

        {homeGrid ? (
          <p className="mb-2 truncate text-sm font-semibold text-text">
            {[item.brand_name, sizeLabel && `ზომა ${sizeLabel}`].filter(Boolean).join(" · ") || conditionLabel(item.condition)}
          </p>
        ) : (
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1 text-xs font-medium text-text-soft sm:gap-1.5" data-card-meta>
            {sizeLabel ? (
              <span className="max-w-full rounded-full bg-brand-soft px-2 py-0.5 font-bold text-brand sm:px-2.5 sm:py-1" data-card-size>
                ზომა {sizeLabel}
              </span>
            ) : null}
            <span className="max-w-full rounded-full bg-surface-alt px-2 py-0.5 sm:px-2.5 sm:py-1">
              {conditionLabel(item.condition)}
            </span>
            {locationLabel ? (
              <span className="flex max-w-full items-center gap-1 rounded-full bg-surface-alt px-2 py-0.5 sm:px-2.5 sm:py-1">
                <LocationIcon />
                <span className="break-words">{locationLabel}</span>
              </span>
            ) : null}
          </div>
        )}

        <div className="mt-auto border-t border-line/75 pt-2.5 sm:pt-3">
          {sellerHref ? (
            <Link
              href={sellerHref}
              prefetch={false}
              aria-label={isStore ? `${sellerLabel} — მაღაზიის გვერდი` : `${sellerLabel} — გამყიდველის გვერდი`}
              className="group/seller relative z-20 -mx-1 flex min-w-0 items-center gap-2 rounded-xl px-1.5 py-1 text-xs text-text-soft transition hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
            >
              {sellerIdentity}
              <span className="shrink-0 text-text-soft transition group-hover/seller:translate-x-0.5 group-hover/seller:text-brand">
                <SellerArrowIcon />
              </span>
            </Link>
          ) : (
            <div className="flex min-w-0 items-center gap-2 px-0.5 py-1 text-[11px] text-text-soft sm:text-xs">
              {sellerIdentity}
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

export function MarketplaceProductCardSkeleton() {
  return (
    <div aria-hidden="true" className="min-w-0 rounded-[20px] border border-line bg-white p-2 sm:rounded-[22px] sm:p-2.5">
      <div className="ui-skeleton aspect-[4/5] w-full rounded-[15px] sm:rounded-[16px]" />
      <div className="ui-skeleton mt-3 h-4 w-4/5" />
      <div className="ui-skeleton mt-2 h-5 w-2/5" />
      <div className="ui-skeleton mt-2 h-5 w-3/5" />
      <div className="ui-skeleton mt-3 h-7 w-full rounded-xl" />
    </div>
  )
}
