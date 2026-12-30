import { REVIEWS_ENABLED } from "@/lib/review-feature"
import type { Metadata } from "next"
import type { User } from "@supabase/supabase-js"
import { cache } from "react"
import { getCachedPublicRows, getCachedPublicBatch, type PublicQuery } from "@/lib/public-marketplace-cache"
import { refreshPromotion } from "@/lib/promotion-expiry"
import { rankSimilarListings } from "@/lib/discovery"
import type { ViewerFavoriteOffer } from "@/components/listings/ListingOfferPanel"
import { ka } from "@/lib/i18n/ka"
import { conditionLabel, listingPriceLabel } from "@/lib/listings"
import { getSafeImageSource } from "@/lib/media"
import { fetchSellerReviewData } from "@/lib/reviews"
import { absoluteUrl, truncateDescription } from "@/lib/seo"
import { DEFAULT_SHARE_IMAGE } from "@/lib/share-image"
import { buildListingCardDescription } from "@/lib/share-post"
import { SITE_DESCRIPTION_KA, SITE_NAME } from "@/lib/site"
import { hasStorePhone } from "@/lib/store-phone-server"
import { createClient } from "@/lib/supabase/server"
import { isValidListingSlug } from "@/lib/listing-slug"
import { getDuplicateListingCanonicals } from "@/lib/listing-duplicates-server"
import type { CatalogListing, ListingImage } from "@/types/marketplace"
import type { SellerReviewData } from "@/types/review"

const OWNER_VISIBLE_STATUSES = new Set(["active", "reserved", "sold"])

export const listingSelect =
  "id, public_id, seller_id, slug, title, description, price, currency, condition, sale_type, city, material, color, gender, is_vip, is_promoted, is_featured, vip_until, promoted_until, featured_until, featured_slot, promotion_tier, brand_name, size_label, category_name, category_slug, seller_username, seller_full_name, seller_created_at, seller_is_verified, seller_type, seller_avatar_url, seller_store_logo_url, cover_image_url, published_at, favorites_count, views_count, status"

const relatedListingSelect =
  "id, public_id, seller_id, slug, title, price, currency, condition, sale_type, city, material, color, gender, is_vip, is_promoted, is_featured, vip_until, promoted_until, featured_until, promotion_tier, brand_name, size_label, category_name, category_slug, seller_username, seller_full_name, seller_is_verified, seller_type, seller_avatar_url, seller_store_logo_url, cover_image_url, published_at, favorites_count, views_count, status"

export const publicSellerSelect =
  "id, username, full_name, bio, city, created_at, is_seller_verified, is_suspended, avatar_url, seller_type, store_logo_url, tiktok_username, tiktok_live_until"

export type ListingPageQueryParams = {
  chatError?: string | string[]
  favorite?: string | string[]
  report?: string | string[]
  safety?: string | string[]
  review?: string | string[]
}

export type ListingSellerProfile = {
  id?: string
  username?: string | null
  full_name?: string | null
  bio?: string | null
  city?: string | null
  created_at?: string | null
  is_seller_verified?: boolean | null
  is_suspended?: boolean | null
  avatar_url?: string | null
  seller_type?: string | null
  store_logo_url?: string | null
  store_banner_url?: string | null
  has_store_phone?: boolean
  store_whatsapp?: string | null
  store_telegram?: string | null
  store_instagram?: string | null
  store_facebook?: string | null
  store_website?: string | null
  store_hours?: string | null
  store_address?: string | null
  store_map_url?: string | null
  tiktok_username?: string | null
  tiktok_live_until?: string | null
}

export type ListingPageData = {
  listing: CatalogListing
  measurements: unknown
  images: ListingImage[]
  sellerProfile: ListingSellerProfile | null
  sellerActiveListingsCount: number
  similarItems: CatalogListing[]
  favoriteIds: string[]
  favoriteOffer: ViewerFavoriteOffer | null
  isFavorited: boolean
  isAuthenticated: boolean
  isOwner: boolean
  canChat: boolean
  isBlocked: boolean
  isBlockedBySeller: boolean
  isBuyerParticipant: boolean
  canReview: boolean
  viewerId: string | null
  authenticatedUser: Pick<User, "id"> | null
  reviewData: SellerReviewData
}

export { isValidListingSlug }

export function canRenderListingStatus(
  status: string | null | undefined,
  isOwner: boolean,
  isParticipant = false,
) {
  if (status === "active") return true
  return (isOwner || isParticipant) && OWNER_VISIBLE_STATUSES.has(String(status ?? ""))
}

export function listingDetailStatusLabel(status?: string | null) {
  if (status === "reserved") return ka.listingDetail.reserved
  if (status === "sold") return ka.listingDetail.sold
  return ka.listingDetail.available
}

export function reportMessageLabel(value?: string) {
  switch (value) {
    case "ok":
      return "რეპორტი მიღებულია. მადლობა უკუკავშირისთვის."
    case "user-ok":
      return "მომხმარებლის რეპორტი მიღებულია. მადლობა უკუკავშირისთვის."
    case "own":
      return "საკუთარ განცხადებას ვერ დაარეპორტებ."
    default:
      return value || ""
  }
}

export function safetyMessageLabel(value?: string) {
  switch (value) {
    case "blocked":
      return "მომხმარებელი დაბლოკილია. მასთან ახალი შეტყობინებების გაცვლა შეჩერდა."
    case "unblocked":
      return "მომხმარებელს ბლოკი მოეხსნა."
    default:
      return value || ""
  }
}

export function formatJoinDate(value?: string | null) {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""

  return new Intl.DateTimeFormat("ka-GE", {
    year: "numeric",
    month: "long",
  }).format(date)
}

export function buildReasons(
  listing: CatalogListing,
  sellerVerified: boolean,
  sellerActiveListingsCount: number,
) {
  const reasons: string[] = []
  reasons.push(`${conditionLabel(listing.condition)} მდგომარეობა`)
  if (listing.brand_name) reasons.push(`ბრენდი: ${listing.brand_name}`)
  if (listing.size_label) reasons.push(`ზომა: ${listing.size_label}`)
  if (sellerVerified) reasons.push("დადასტურებული გამყიდველი")
  else if (sellerActiveListingsCount > 1) {
    reasons.push(`${sellerActiveListingsCount} აქტიური განცხადება გამყიდველთან`)
  }
  if (listing.city) reasons.push(`ქალაქი: ${listing.city}`)
  return reasons.slice(0, 4)
}

function getMetadataImage(value?: string | null) {
  const safe = getSafeImageSource(value)
  if (!safe) return DEFAULT_SHARE_IMAGE.url
  return safe.startsWith("/") ? absoluteUrl(safe) : safe
}

const fetchMetadataListing = cache(async (slug: string) => {
  if (!isValidListingSlug(slug)) return null

  const supabase = await createClient()
  // Authorization and price/status are live even when the public description is cached.
  const { data: live, error } = await supabase.from("listings_catalog")
    .select("id, status, price, currency, sale_type, is_vip, is_promoted, is_featured, vip_until, promoted_until, featured_until, promotion_tier")
    .eq("slug", slug).maybeSingle()
  if (error) throw new Error("LISTING_METADATA_QUERY_FAILED", { cause: error })
  if (!live) return null
  if (live.status !== "active") {
    const response = await supabase.from("listings_catalog").select(listingSelect).eq("slug", slug).maybeSingle()
    if (response.error) throw new Error("LISTING_METADATA_QUERY_FAILED", { cause: response.error })
    return response.data as CatalogListing | null
  }
  const cached = await getCachedPublicRows<CatalogListing>({
    table: "listings_catalog", select: listingSelect, eq: [["slug", slug], ["status", "active"]], single: true,
  })
  // A slug may have been reused or the listing changed between the two reads.
  if (!cached.data || cached.data.id !== live.id) return null
  return refreshPromotion({ ...cached.data, ...live } as CatalogListing)
})

function buildListingSeoTitle(listing: CatalogListing) {
  const baseTitle = listing.title.trim()
  const normalizedTitle = baseTitle.toLowerCase()
  const context: string[] = []

  if (baseTitle.length < 24) {
    if (
      listing.brand_name &&
      !normalizedTitle.includes(listing.brand_name.trim().toLowerCase())
    ) {
      context.push(listing.brand_name.trim())
    }

    if (
      listing.category_name &&
      !normalizedTitle.includes(listing.category_name.trim().toLowerCase())
    ) {
      context.push(listing.category_name.trim())
    }

    if (listing.size_label) context.push(`ზომა ${listing.size_label}`)
    if (listing.city) context.push(listing.city.trim())
  }

  const contextLimit = baseTitle.length < 12 ? 2 : 1
  const descriptiveTitle =
    context.length > 0
      ? `${baseTitle} · ${context.slice(0, contextLimit).join(" · ")}`
      : baseTitle

  return `${descriptiveTitle} — ${listingPriceLabel(listing.price, listing.currency, listing.sale_type)}`
}

const LISTING_CANONICAL_WAIT_MS = 1000

export async function generateListingMetadata(slug: string): Promise<Metadata | null> {
  const listing = await fetchMetadataListing(slug)
  if (!listing || !OWNER_VISIBLE_STATUSES.has(String(listing.status ?? ""))) return null

  const title = buildListingSeoTitle(listing)
  const description = truncateDescription(
    listing.description || [listing.category_name, listing.brand_name].filter(Boolean).join(" · "),
    155,
  ) || SITE_DESCRIPTION_KA
  // The share card is read in a Facebook or Telegram feed, not in a search
  // result, so it leads with the facts a buyer scans for.
  const cardDescription = buildListingCardDescription(
    {
      sizeLabel: listing.size_label,
      conditionText: listing.condition ? conditionLabel(listing.condition) : null,
      city: listing.city,
      brandName: listing.brand_name,
    },
    listing.description,
  ) || description
  const path = `/listing/${listing.slug}`
  // A seller's repost of an older listing (same item, same photo) names the
  // older page as canonical, so search engines index one page per item.
  // A page never waits long for this SEO hint; it keeps its own canonical instead.
  const duplicateCanonicals = listing.status === "active"
    ? await getDuplicateListingCanonicals({ waitMs: LISTING_CANONICAL_WAIT_MS })
    : {}
  const duplicateOf = Object.hasOwn(duplicateCanonicals, listing.slug)
    ? duplicateCanonicals[listing.slug]
    : undefined
  const canonicalUrl = absoluteUrl(
    duplicateOf && isValidListingSlug(duplicateOf) ? `/listing/${duplicateOf}` : path,
  )
  const imageUrl = getMetadataImage(listing.cover_image_url)

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    ...(listing.status === "active"
      ? {}
      : { robots: { index: false, follow: false } }),
    openGraph: {
      title,
      description: cardDescription,
      url: canonicalUrl,
      type: "website",
      siteName: SITE_NAME,
      images: [{ url: imageUrl, alt: listing.title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: cardDescription,
      images: [imageUrl],
    },
  }
}

export async function fetchListingPageData(slug: string): Promise<ListingPageData | null> {
  if (!isValidListingSlug(slug)) return null

  const supabase = await createClient()
  const [authResponse, listingResponse] = await Promise.all([
    supabase.auth.getUser(),
    fetchMetadataListing(slug).then((data) => ({ data, error: null })),
  ])

  if (listingResponse.error) {
    throw new Error("LISTING_QUERY_FAILED", { cause: listingResponse.error })
  }

  const user = authResponse.data.user
  const listing = listingResponse.data as CatalogListing | null
  if (!listing) return null

  const isOwner = Boolean(user?.id && listing.seller_id === user.id)
  const shouldCheckBuyerParticipation = Boolean(
    user &&
      !isOwner &&
      listing.seller_id &&
      (listing.status === "reserved" || listing.status === "sold"),
  )
  const buyerChatResponse = shouldCheckBuyerParticipation
    ? await supabase
        .from("chats")
        .select("id")
        .eq("listing_id", listing.id)
        .eq("buyer_id", user!.id)
        .eq("seller_id", listing.seller_id!)
        .maybeSingle()
    : { data: null, error: null }

  if (buyerChatResponse.error) {
    throw new Error("LISTING_PARTICIPANT_QUERY_FAILED", {
      cause: buyerChatResponse.error,
    })
  }

  const isBuyerParticipant = Boolean(buyerChatResponse.data)
  if (!canRenderListingStatus(listing.status, isOwner, isBuyerParticipant)) return null

  const selectedBuyerResponse =
    user && !isOwner && listing.status === "sold"
      ? await supabase.rpc("is_selected_listing_buyer", { p_listing_id: listing.id })
      : { data: false, error: null }

  if (selectedBuyerResponse.error) {
    throw new Error("LISTING_SELECTED_BUYER_QUERY_FAILED", {
      cause: selectedBuyerResponse.error,
    })
  }

  const isSelectedBuyer = Boolean(selectedBuyerResponse.data)
  const isActive = listing.status === "active"
  const sellerProfileQuery = listing.seller_id
    ? supabase
        .from("profiles")
        .select(publicSellerSelect)
        .eq("id", listing.seller_id)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null })

  const relatedSpec = (column: string, value: string | null | undefined, limit: number): PublicQuery | null =>
    isActive && value ? { table: "listings_catalog", select: relatedListingSelect,
      eq: [["status", "active"], [column, value]], neq: [["id", listing.id]], order: "published_at", limit } : null
  // One cache lookup for the public related bundle, rather than one per query.
  const related = getCachedPublicBatch([
    isActive ? { table: "listing_images", select: "id, image_url, sort_order",
      eq: [["listing_id", listing.id]], order: "sort_order", ascending: true } : null,
    listing.seller_id ? { table: "listings", select: "id", count: true, head: true,
      eq: [["seller_id", listing.seller_id], ["status", "active"]] } : null,
    relatedSpec("category_slug", listing.category_slug, 48),
    relatedSpec("gender", listing.gender, 32),
    relatedSpec("brand_name", listing.brand_name, 24),
    isActive ? { table: "listings", select: "measurements", eq: [["id", listing.id]] } : null,
  ])
  const sellerActiveCountQuery = related.then((rows) => rows[1])
  const similarCategoryQuery = related.then((rows) => rows[2])
  const similarGenderQuery = related.then((rows) => rows[3])
  const similarBrandQuery = related.then((rows) => rows[4])

  const shouldLoadRelationshipData = Boolean(
    user && !isOwner && (isActive || isBuyerParticipant),
  )
  const shouldLoadFavoriteData = Boolean(user && !isOwner && isActive)
  // Reviews are paused (lib/review-feature.ts): skip the query entirely.
  const reviewDataQuery = REVIEWS_ENABLED && listing.seller_id
    ? fetchSellerReviewData(supabase, listing.seller_id, {
        listingId: listing.id,
        limit: 12,
      })
    : Promise.resolve({
        summary: { reviewCount: 0, averageScore: null },
        reviews: [],
      } satisfies SellerReviewData)
  const [
    imagesResponse,
    sellerProfileResponse,
    sellerPhoneAvailable,
    sellerActiveCountResponse,
    similarCategoryResponse,
    similarGenderResponse,
    similarBrandResponse,
    measurementsResponse,
    favoriteRowResponse,
    favoritesResponse,
    myBlockResponse,
    theirBlockResponse,
    viewerProfileResponse,
    reviewData,
    favoriteOfferResponse,
  ] = await Promise.all([
    isActive
      ? related.then((rows) => rows[0])
      : supabase.from("listing_images").select("id, image_url, sort_order")
          .eq("listing_id", listing.id).order("sort_order", { ascending: true }),
    sellerProfileQuery,
    listing.seller_id ? hasStorePhone(listing.seller_id) : Promise.resolve(false),
    sellerActiveCountQuery,
    similarCategoryQuery,
    similarGenderQuery,
    similarBrandQuery,
    // Reserved/sold listings are not in the public batch; RLS lets the owner and chat buyer read them.
    isActive
      ? related.then((rows) => rows[5])
      : supabase.from("listings").select("measurements").eq("id", listing.id),
    shouldLoadFavoriteData
      ? supabase
          .from("favorites")
          .select("id")
          .eq("user_id", user!.id)
          .eq("listing_id", listing.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    user
      ? supabase.from("favorites").select("listing_id").eq("user_id", user.id)
      : Promise.resolve({ data: [] as { listing_id: string }[], error: null }),
    shouldLoadRelationshipData && listing.seller_id
      ? supabase
          .from("user_blocks")
          .select("id")
          .eq("blocker_id", user!.id)
          .eq("blocked_id", listing.seller_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    shouldLoadRelationshipData && listing.seller_id
      ? supabase
          .from("user_blocks")
          .select("id")
          .eq("blocker_id", listing.seller_id)
          .eq("blocked_id", user!.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    shouldLoadRelationshipData
      ? supabase
          .from("profiles")
          .select("id, is_suspended")
          .eq("id", user!.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    reviewDataQuery,
    // A seller's private discount for this viewer. Optional: an error only hides the banner.
    shouldLoadFavoriteData
      ? supabase
          .from("listing_favorite_offers")
          .select("id, amount, expires_at")
          .eq("listing_id", listing.id)
          .eq("buyer_id", user!.id)
          .eq("status", "pending")
          .gt("expires_at", new Date().toISOString())
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])

  const criticalError =
    imagesResponse.error ||
    sellerProfileResponse.error ||
    sellerActiveCountResponse.error ||
    similarCategoryResponse.error ||
    similarGenderResponse.error ||
    similarBrandResponse.error ||
    viewerProfileResponse.error

  if (criticalError) {
    throw new Error("LISTING_RELATED_QUERY_FAILED", { cause: criticalError })
  }

  const sellerProfile = (sellerProfileResponse.data
    ? { ...sellerProfileResponse.data, has_store_phone: sellerPhoneAvailable }
    : null) as ListingSellerProfile | null
  const isBlocked = Boolean(myBlockResponse.data)
  const isBlockedBySeller = Boolean(theirBlockResponse.data)
  const canChat =
    shouldLoadRelationshipData &&
    isActive &&
    !isBlocked &&
    !isBlockedBySeller &&
    !sellerProfile?.is_suspended
  const canReview = Boolean(
    REVIEWS_ENABLED &&
    listing.status === "sold" &&
      isSelectedBuyer &&
      !isBlocked &&
      !isBlockedBySeller &&
      !sellerProfile?.is_suspended &&
      !viewerProfileResponse.data?.is_suspended,
  )
  const similarItems = rankSimilarListings(
    listing,
    [
      ...((similarCategoryResponse.data ?? []) as CatalogListing[]),
      ...((similarGenderResponse.data ?? []) as CatalogListing[]),
      ...((similarBrandResponse.data ?? []) as CatalogListing[]),
    ],
    8,
  ).map((item) => refreshPromotion(item))

  return {
    listing,
    measurements: (measurementsResponse.data as { measurements: unknown }[] | null)?.[0]?.measurements ?? null,
    images: (imagesResponse.data ?? []) as ListingImage[],
    sellerProfile,
    sellerActiveListingsCount: sellerActiveCountResponse.count ?? 0,
    similarItems,
    favoriteIds: (favoritesResponse.data ?? []).map((item) => item.listing_id),
    favoriteOffer: favoriteOfferResponse.data
      ? { ...favoriteOfferResponse.data, // Same rule as respond_favorite_offer: a later public price drop wins.
          amount: Math.min(Number(favoriteOfferResponse.data.amount), Number(listing.price)) } as ViewerFavoriteOffer
      : null,
    isFavorited: Boolean(favoriteRowResponse.data),
    isAuthenticated: Boolean(user),
    isOwner,
    canChat,
    isBlocked,
    isBlockedBySeller,
    isBuyerParticipant,
    canReview,
    viewerId: user?.id ?? null,
    authenticatedUser: user ? { id: user.id } : null,
    reviewData,
  }
}
