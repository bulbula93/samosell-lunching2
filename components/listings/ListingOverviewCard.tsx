import Link from "next/link"
import { getCatalogItemLabel, MATERIAL_TYPED_CATEGORIES } from "@/lib/catalog-taxonomy"
import FavoriteToggleForm from "@/components/favorites/FavoriteToggleForm"
import ListingOfferPanel, { type ViewerFavoriteOffer } from "@/components/listings/ListingOfferPanel"
import MobileListingActionBar from "@/components/listings/MobileListingActionBar"
import ReviewSummary from "@/components/reviews/ReviewSummary"
import SellerPhoneReveal from "@/components/sellers/SellerPhoneReveal"
import SellerTrustBadges from "@/components/sellers/SellerTrustBadges"
import Avatar from "@/components/shared/Avatar"
import TikTokLiveBadge from "@/components/shared/TikTokLiveBadge"
import StoryRingAvatar from "@/components/stories/StoryRingAvatar"
import type { StoryOwner } from "@/types/story"
import ListingSocialShare from "@/components/listings/ListingSocialShare"
import { buildListingShareCaption } from "@/lib/share-post"
import { measurementRows } from "@/lib/listing-measurements"
import { ka } from "@/lib/i18n/ka"
import {
  conditionLabel,
  listingPriceLabel,
  formatPublishedDate,
  genderLabel,
} from "@/lib/listings"
import {
  listingDetailStatusLabel,
  type ListingSellerProfile,
} from "@/lib/listing-page"
import { getSellerTrustSignals } from "@/lib/seller-trust"
import type { CatalogListing } from "@/types/marketplace"
import type { SellerReviewSummary } from "@/types/review"

type ListingOverviewCardProps = {
  listing: CatalogListing
  measurements?: unknown
  sellerProfile?: ListingSellerProfile | null
  sellerLabel: string
  sellerAvatarSrc: string | null
  sellerActiveListingsCount: number
  isOwner: boolean
  isAuthenticated: boolean
  canChat: boolean
  isFavorited: boolean
  chatError: string
  favoriteError: string
  reportFlash: string
  reportIsError?: boolean
  safetyFlash?: string
  safetyIsError?: boolean
  isBlocked: boolean
  isBlockedBySeller: boolean
  sellerSuspended: boolean
  sellerReviewSummary?: SellerReviewSummary
  shareUrl: string
  searchId?: string | null
  sellerStoryOwner?: StoryOwner | null
  currentUserId?: string | null
  favoriteOffer?: ViewerFavoriteOffer | null
}

type DetailItem = {
  label: string
  value: string
}

function statusClasses(status?: string | null) {
  if (status === "sold") return "border-neutral-300 bg-neutral-100 text-neutral-800"
  if (status === "reserved") return "border-amber-200 bg-amber-50 text-amber-900"
  return "border-emerald-200 bg-emerald-50 text-emerald-900"
}

function getStatusMessage(status?: string | null) {
  if (status === "reserved") return ka.listingDetail.reservedMessage
  if (status === "sold") return ka.listingDetail.soldMessage
  return ""
}

const SECTION_CATEGORY_SLUGS = new Set(["women", "men", "kids"])

/** Size, condition and city are what buyers check first — shown as chips right under the price. */
function buildQuickFacts(listing: CatalogListing) {
  return [
    listing.size_label ? `${ka.listingDetail.size}: ${listing.size_label}` : null,
    listing.condition ? conditionLabel(listing.condition) : null,
    listing.city ? `📍 ${listing.city}` : null,
  ].filter((fact): fact is string => Boolean(fact))
}

/** Long descriptions start collapsed (CSS-only toggle, no client JavaScript). */
export function isLongDescription(text: string) {
  return text.length > 280 || text.split("\n").length > 6
}

function buildDetailItems(listing: CatalogListing) {
  const details: Array<DetailItem | null> = [
    listing.category_name
      ? { label: ka.listingDetail.category, value: listing.category_name }
      : null,
    listing.brand_name
      ? { label: ka.listingDetail.brand, value: listing.brand_name }
      : null,
    listing.color
      ? { label: ka.listingDetail.color, value: listing.color }
      : null,
    listing.material
      ? MATERIAL_TYPED_CATEGORIES.has(listing.category_slug ?? "")
        // Perfume concentration / cosmetics type are stored in `material`.
        ? { label: "ტიპი", value: getCatalogItemLabel(listing.material) }
        : { label: ka.listingDetail.material, value: listing.material }
      : null,
    // "კატეგორია: ქალებისთვის" already says who it is for — only show gender when it adds information.
    listing.gender && !SECTION_CATEGORY_SLUGS.has(listing.category_slug ?? "")
      ? { label: ka.listingDetail.section, value: genderLabel(listing.gender) }
      : null,
  ]

  return details.filter((item): item is DetailItem => Boolean(item))
}

export default function ListingOverviewCard({
  listing,
  measurements = null,
  sellerProfile,
  sellerLabel,
  sellerAvatarSrc,
  sellerActiveListingsCount,
  isOwner,
  isAuthenticated,
  canChat,
  isFavorited,
  chatError,
  favoriteError,
  reportFlash,
  reportIsError = false,
  safetyFlash = "",
  safetyIsError = false,
  isBlocked,
  isBlockedBySeller,
  sellerSuspended,
  sellerReviewSummary,
  shareUrl,
  searchId = null,
  sellerStoryOwner = null,
  currentUserId = null,
  favoriteOffer = null,
}: ListingOverviewCardProps) {
  const isActive = listing.status === "active"
  const statusMessage = getStatusMessage(listing.status)
  const details = buildDetailItems(listing)
  const measurementItems = measurementRows(measurements)
  const quickFacts = buildQuickFacts(listing)
  const description = listing.description?.trim() || ""
  // "ხელმისაწვდომია" is the default state — only reserved/sold (or VIP) earn a badge row on top.
  const showStatusRow = !isActive || Boolean(listing.is_vip)
  // Many sellers type the brand as the title — don't print the same word twice.
  const showBrandLine = Boolean(
    listing.brand_name &&
      listing.brand_name.trim().toLocaleLowerCase() !== listing.title.trim().toLocaleLowerCase(),
  )
  const descriptionIsLong = isLongDescription(description)
  const sellerProfileHref = sellerProfile?.username
    ? `/seller/${encodeURIComponent(sellerProfile.username)}`
    : null
  const listingReturnPath = searchId
    ? `/listing/${listing.slug}?search_id=${encodeURIComponent(searchId)}`
    : `/listing/${listing.slug}`
  const sellerTrustSignals = sellerProfile
    ? getSellerTrustSignals({
        profile: sellerProfile,
        reviewSummary: sellerReviewSummary,
      }).filter((signal) => !["reviews", "verified", "phone", "tenure"].includes(signal.key))
    : []
  const messagingUnavailable =
    isActive &&
    !isOwner &&
    isAuthenticated &&
    !canChat &&
    (isBlocked || isBlockedBySeller || sellerSuspended)

  return (
    <article
      aria-labelledby="listing-title"
      className="ui-card min-w-0 p-4 sm:p-6 lg:sticky lg:top-28"
    >
      {showStatusRow ? (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 sm:mb-5 sm:gap-3">
        <span
          className={`inline-flex min-h-8 items-center rounded-full border px-3 py-1.5 text-xs font-bold ${statusClasses(listing.status)}`}
        >
          {listingDetailStatusLabel(listing.status)}
        </span>
        {listing.is_vip && isActive ? (
          <span className="ui-pill-vip">VIP</span>
        ) : null}
      </div>
      ) : null}

      <header>
        {showBrandLine ? (
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.12em] text-brand sm:mb-2 sm:text-sm">
            {listing.brand_name}
          </p>
        ) : null}
        <h1
          id="listing-title"
          className="break-words text-lg font-black leading-snug text-text [overflow-wrap:anywhere] sm:text-3xl"
        >
          {listing.title}
        </h1>
        <p className="mt-1.5 text-2xl font-black tracking-tight text-text sm:mt-4 sm:text-4xl">
          {listingPriceLabel(listing.price, listing.currency, listing.sale_type)}
        </p>
        {quickFacts.length > 0 ? (
          <ul aria-label="მთავარი ინფორმაცია" className="mt-2.5 flex flex-wrap gap-1.5 sm:mt-3 sm:gap-2">
            {quickFacts.map((fact) => (
              <li key={fact} className="inline-flex min-h-7 items-center rounded-full border border-line bg-surface-alt px-2.5 py-0.5 text-xs font-semibold text-text sm:min-h-8 sm:px-3 sm:py-1 sm:text-sm">
                {fact}
              </li>
            ))}
          </ul>
        ) : null}
      </header>

      {isActive && !isOwner && listing.price > 0 && listing.sale_type !== "gift" && (canChat || !isAuthenticated) ? (
        <ListingOfferPanel
          listingId={listing.id}
          listingSlug={listing.slug}
          price={Number(listing.price)}
          currency={listing.currency}
          isAuthenticated={isAuthenticated}
          favoriteOffer={favoriteOffer}
        />
      ) : null}

      {statusMessage ? (
        <p
          role="status"
          className="mt-5 rounded-xl border border-line bg-surface-alt px-4 py-3 text-sm leading-6 text-text-soft"
        >
          {statusMessage}
        </p>
      ) : null}

      {/* Phones: the action bar is pinned to the bottom of the screen, so this card's chrome
          would only repeat it. From md up the button lives inside this card. */}
      <section aria-labelledby="listing-contact-heading" className="md:mt-5 md:rounded-2xl md:border md:border-brand/15 md:bg-brand-soft/25 md:p-4">
        <h2 id="listing-contact-heading" className="sr-only md:not-sr-only md:text-base md:font-black md:text-text">
          {isOwner ? "მართე განცხადება" : isActive ? "დაუკავშირდი გამყიდველს" : "ნახე სხვა ნივთები"}
        </h2>
        {!isOwner ? (
          <p className="mt-2 hidden text-sm text-text-soft md:block">
            გამყიდველი: {sellerProfileHref ? <Link href={sellerProfileHref} className="font-semibold text-brand underline underline-offset-4">{sellerLabel}</Link> : <span className="font-semibold text-text">{sellerLabel}</span>}
          </p>
        ) : null}
        <div className="md:mt-3">
          <MobileListingActionBar
            listingId={listing.id}
            listingSlug={listing.slug}
            sellerLabel={sellerLabel}
            sellerAvatarSrc={sellerAvatarSrc}
            listingTitle={listing.title}
            listingImageSrc={listing.cover_image_url}
            price={listing.price}
            currency={listing.currency}
            saleType={listing.sale_type}
            isActive={isActive}
            availabilityLabel={listingDetailStatusLabel(listing.status)}
            isOwner={isOwner}
            isAuthenticated={isAuthenticated}
            canChat={canChat}
            messagingUnavailable={messagingUnavailable}
            listingReturnPath={listingReturnPath}
          />
        </div>
        {!isOwner && isActive && !messagingUnavailable ? (
          <p className="mt-3 hidden text-xs leading-6 text-text-soft md:block">ნივთის მიღებისა და გადახდის პირობები უშუალოდ გამყიდველთან შეათანხმე.</p>
        ) : null}
        {messagingUnavailable ? (
          <p role="status" className="mt-4 rounded-xl border border-line bg-surface-alt px-4 py-3 text-sm leading-6 text-text-soft md:mt-3 md:border-0 md:bg-transparent md:p-0">{ka.listingDetail.messageUnavailable}</p>
        ) : null}
      </section>

      {description ? (
        <section aria-labelledby="listing-description-heading" className="mt-4 md:mt-6" data-testid="listing-description">
          <h2 id="listing-description-heading" className="text-lg font-black text-text">
            {ka.listingDetail.description}
          </h2>
          <div className="mt-2 rounded-[4px_18px_18px_18px] border-[1.5px] border-[#d5dcda] bg-white px-4 py-3.5 shadow-[0_2px_10px_rgba(7,63,59,0.06)]">
            {descriptionIsLong ? <input id="listing-description-toggle" type="checkbox" className="peer sr-only" /> : null}
            <p className={`whitespace-pre-wrap break-words text-base font-medium leading-7 text-text [overflow-wrap:anywhere] ${descriptionIsLong ? "line-clamp-6 peer-checked:line-clamp-none" : ""}`}>
              {description}
            </p>
            {descriptionIsLong ? (
              <label htmlFor="listing-description-toggle" className="mt-1 inline-flex min-h-10 cursor-pointer items-center text-sm font-bold text-brand underline underline-offset-4 peer-checked:hidden">
                სრულად წაკითხვა
              </label>
            ) : null}
          </div>
        </section>
      ) : null}

      {details.length > 0 ? (
        <section aria-labelledby="listing-details-heading" className="mt-6 border-t border-line pt-5">
          <h2 id="listing-details-heading" className="text-lg font-black text-text">
            {ka.listingDetail.details}
          </h2>
          <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3">
            {details.map((item) => (
              <div key={item.label} className="min-w-0 border-b border-line/70 pb-3">
                <dt className="text-xs font-semibold text-text-soft">{item.label}</dt>
                <dd className="mt-1 break-words text-sm font-bold text-text [overflow-wrap:anywhere]">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {measurementItems.length > 0 ? (
        <section aria-labelledby="listing-measurements-heading" className="mt-6 border-t border-line pt-5">
          <h2 id="listing-measurements-heading" className="text-lg font-black text-text">გაზომვები</h2>
          <p className="mt-1 text-xs text-text-soft">ბრტყლად გაშლილი ნივთის ზომები, გამყიდველის მითითებით.</p>
          <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-3">
            {measurementItems.map((item) => (
              <div key={item.key} className="min-w-0 border-b border-line/70 pb-3">
                <dt className="text-xs font-semibold text-text-soft">{item.label}</dt>
                <dd className="mt-1 text-sm font-bold text-text">{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}


      <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-xs text-text-soft">
        {listing.public_id ? (
          <span>
            ნივთის ID: <strong className="font-black text-text">{listing.public_id}</strong>
          </span>
        ) : null}
        {listing.published_at ? (
          <span>
            {ka.listingDetail.published}: {formatPublishedDate(listing.published_at)}
          </span>
        ) : null}
        {(listing.views_count ?? 0) > 0 ? (
          <span>
            {listing.views_count} {ka.listingDetail.views}
          </span>
        ) : null}
        {(listing.favorites_count ?? 0) > 0 ? (
          <span>
            {listing.favorites_count} {ka.listingDetail.favorites}
          </span>
        ) : null}
      </div>

      <section aria-labelledby="listing-seller-heading" className="mt-7 border-t border-line pt-6">
        <h2 id="listing-seller-heading" className="text-lg font-black text-text">
          {ka.listingDetail.seller}
        </h2>

        <div className="mt-4 flex min-w-0 items-center gap-3">
          <div className="relative shrink-0">
            {sellerStoryOwner ? (
              <StoryRingAvatar owner={sellerStoryOwner} currentUserId={currentUserId} sizeClassName="h-14 w-14" textClassName="text-base" />
            ) : sellerProfileHref ? (
              <Link
                href={sellerProfileHref}
                aria-label={`${sellerLabel} — ${ka.listingDetail.viewProfile}`}
                className="shrink-0 rounded-full"
              >
                <Avatar
                  src={sellerAvatarSrc}
                  alt={sellerLabel}
                  fallbackText={sellerLabel}
                  sizeClassName="h-14 w-14"
                  textClassName="text-base"
                />
              </Link>
            ) : (
              <Avatar
                src={sellerAvatarSrc}
                alt={sellerLabel}
                fallbackText={sellerLabel}
                sizeClassName="h-14 w-14"
                textClassName="text-base"
                className="shrink-0"
              />
            )}
            <TikTokLiveBadge
              username={sellerProfile?.tiktok_username}
              liveUntil={sellerProfile?.tiktok_live_until}
              className="absolute -bottom-2 left-1/2 z-20 -translate-x-1/2"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {sellerProfileHref ? (
                <Link
                  href={sellerProfileHref}
                  className="min-w-0 truncate rounded-md text-base font-black text-text transition hover:text-brand"
                >
                  {sellerLabel}
                </Link>
              ) : (
                <p className="min-w-0 truncate text-base font-black text-text">{sellerLabel}</p>
              )}
              {(sellerProfile?.is_seller_verified || listing.seller_is_verified) ? (
                <span
                  title="დადასტურებული გამყიდველი"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-brand/20 bg-brand-soft px-2 py-1 text-[10px] font-black text-brand"
                >
                  <span aria-hidden="true" className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-brand text-[9px] text-white">✓</span>
                  დადასტურებული
                </span>
              ) : null}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-soft">
              {sellerProfile?.city ? <span>{sellerProfile.city}</span> : null}
              {sellerActiveListingsCount > 0 ? (
                sellerProfileHref ? (
                  <Link
                    href={`${sellerProfileHref}#seller-listings`}
                    className="rounded-sm font-semibold text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    {sellerActiveListingsCount} {ka.listingDetail.activeListings} →
                  </Link>
                ) : (
                  <span>{sellerActiveListingsCount} {ka.listingDetail.activeListings}</span>
                )
              ) : null}
            </div>
            {sellerReviewSummary && sellerReviewSummary.reviewCount > 0 ? (
              <div className="mt-2">
                <ReviewSummary summary={sellerReviewSummary} compact />
              </div>
            ) : null}
          </div>
        </div>

        <SellerTrustBadges signals={sellerTrustSignals} compact className="mt-3" />

        {sellerProfile?.bio ? (
          <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6 text-text-soft [overflow-wrap:anywhere]">
            {sellerProfile.bio}
          </p>
        ) : null}

        {sellerProfile?.has_store_phone ? (
          <SellerPhoneReveal
            listingId={listing.id}
            sellerLabel={sellerLabel}
            className="mt-4"
          />
        ) : null}
      </section>

      <section aria-label="ნივთის მოქმედებები" className="mt-7 border-t border-line pt-6">
        <div className="grid gap-3 sm:grid-cols-2">
          {/* Phones get the heart on the photo instead; the labelled button stays on larger screens. */}
          {isActive && !isOwner ? (
            <div className="hidden sm:block">
              <FavoriteToggleForm
                listingId={listing.id}
                listingSlug={listing.slug}
                nextPath={listingReturnPath}
                isFavorited={isFavorited}
                searchId={searchId}
                className="min-h-11 w-full rounded-xl"
              />
            </div>
          ) : null}

          <ListingSocialShare
            url={shareUrl}
            title={listing.title}
            text={buildListingShareCaption({
              title: listing.title,
              priceText: listingPriceLabel(listing.price, listing.currency, listing.sale_type),
              sizeLabel: listing.size_label,
              conditionText: listing.condition ? conditionLabel(listing.condition) : null,
              city: listing.city,
            })}
            imageUrl={listing.cover_image_url}
            priceText={listingPriceLabel(listing.price, listing.currency, listing.sale_type)}
            className="sm:col-span-2"
          />

        </div>

      </section>

      {chatError ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {chatError}
        </p>
      ) : null}
      {favoriteError ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {favoriteError}
        </p>
      ) : null}
      {reportFlash ? (
        <p
          role={reportIsError ? "alert" : "status"}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            reportIsError
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {reportFlash}
        </p>
      ) : null}
      {safetyFlash ? (
        <p
          role={safetyIsError ? "alert" : "status"}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            safetyIsError
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {safetyFlash}
        </p>
      ) : null}
    </article>
  )
}
