import type { BoostOrder, BoostProduct, PromotionState } from "@/types/boost"

export function canResumeManualBoostCheckout(order: Pick<BoostOrder, "status" | "payment_method" | "payment_provider" | "provider_payment_id" | "provider_checkout_url" | "paid_at" | "approved_at">) {
  return order.status === "pending_payment"
    && ["bank_transfer", "manual_cash"].includes(order.payment_method)
    && !order.payment_provider
    && !order.provider_payment_id
    && !order.provider_checkout_url
    && !order.paid_at
    && !order.approved_at
}

const DAY_IN_MS = 24 * 60 * 60 * 1000

function safeDateValue(value?: string | null) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function placementLabel(value?: string | null) {
  switch (value) {
    case "vip":
      return "VIP"
    case "promoted":
      return "TOP"
    case "featured_home":
      return "მთავარი გვერდის გამორჩეული პოზიცია"
    case "banner_home":
      return "მთავარი გვერდის ბანერი"
    case "combo":
      return "VIP MAX"
    default:
      return value || "VIP"
  }
}

export function boostStatusLabel(value?: string | null, endsAt?: string | null) {
  if (value === "active" && isExpired(endsAt)) return "დასრულებული"

  switch (value) {
    case "pending_payment":
      return "გადახდის მოლოდინში"
    case "under_review":
      return "შემოწმებაში"
    case "approved":
      return "დადასტურებულია"
    case "active":
      return "აქტიური"
    case "expired":
      return "დასრულებული"
    case "rejected":
      return "უარყოფილი"
    case "cancelled":
      return "გაუქმებული"
    default:
      return value || "უცნობი"
  }
}

export function isExpired(value?: string | null) {
  const date = safeDateValue(value)
  return Boolean(date && date.getTime() <= Date.now())
}

export function promotionStateFromListing(listing: PromotionState) {
  const vipDate = safeDateValue(listing.vip_until)
  const promotedDate = safeDateValue(listing.promoted_until)
  const featuredDate = safeDateValue(listing.featured_until)
  const bannerDate = safeDateValue(listing.home_banner_until)

  return {
    isVip: Boolean(listing.is_vip && (!vipDate || vipDate.getTime() > Date.now())),
    isPromoted: Boolean((listing.is_promoted ?? false) || (promotedDate && promotedDate.getTime() > Date.now())),
    isFeatured: Boolean((listing.is_featured ?? false) || (featuredDate && featuredDate.getTime() > Date.now())),
    isHomeBanner: Boolean((listing.is_home_banner ?? false) || (bannerDate && bannerDate.getTime() > Date.now())),
    vipUntil: vipDate,
    promotedUntil: promotedDate,
    featuredUntil: featuredDate,
    featuredSlot: listing.featured_slot ?? null,
    homeBannerUntil: bannerDate,
    homeBannerSlot: listing.home_banner_slot ?? null,
  }
}

export function activePromotionBadges(listing: PromotionState) {
  const state = promotionStateFromListing(listing)
  return [
    state.isFeatured ? `VIP MAX${state.featuredSlot ? ` #${state.featuredSlot}` : ""}` : null,
    state.isPromoted ? "TOP" : null,
    state.isVip ? "VIP" : null,
    state.isHomeBanner ? "მთავარი გვერდის ბანერი" : null,
  ].filter(Boolean) as string[]
}

export function formatDateTime(value?: string | null) {
  const date = safeDateValue(value)
  if (!date) return "—"
  return new Intl.DateTimeFormat("ka-GE", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

export function formatDateOnly(value?: string | null) {
  const date = safeDateValue(value)
  if (!date) return "—"
  return new Intl.DateTimeFormat("ka-GE", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date)
}

export function buildBoostDurationEndsAt(baseValue: string | null | undefined, durationDays: number) {
  const now = new Date()
  const baseDate = safeDateValue(baseValue)
  const anchor = baseDate && baseDate.getTime() > now.getTime() ? baseDate : now
  return new Date(anchor.getTime() + durationDays * DAY_IN_MS).toISOString()
}

export function paymentMethodLabel(value?: string | null) {
  switch (value) {
    case "bank_transfer":
      return "საბანკო გადარიცხვა"
    case "manual_cash":
      return "ქეში / ოფლაინ"
    case "card_external":
      return "გარე ბარათის ლინკი"
    case "tbc_checkout":
      return "TBC Checkout"
    case "flitt":
      return "Flitt / ბარათით გადახდა"
    case "promo_first_vip":
      return "უფასო პირველი VIP"
    case "admin_gift":
      return "საჩუქარი SamoSell-ისგან"
    default:
      return value || "—"
  }
}

export function productPriceLabel(product: Pick<BoostProduct, "price" | "currency" | "duration_days">) {
  return `${product.price} ${product.currency === "GEL" ? "₾" : product.currency} · ${product.duration_days} დღე`
}

export function boostProductName(value?: string | null, placement?: string | null) {
  if (placement) return placementLabel(placement)
  return value || "გაძლიერების პაკეტი"
}

export function boostProductDescription(placement?: string | null, fallback?: string | null) {
  switch (placement) {
    case "vip":
      return "7 დღით განცხადება მიიღებს VIP ბეჯს და გამოჩნდება მთავარი გვერდის „VIP განცხადებების“ ჰორიზონტალურ რიგში. Hero სივრცე მხოლოდ VIP MAX პაკეტისთვისაა."
    case "promoted":
      return "7 დღით განცხადება მიიღებს TOP მონიშვნას და უფრო მაღალ promotion პრიორიტეტს კატალოგსა და შესაბამის კატეგორიებში. VIP რიგსა და Hero-ში TOP მარტო არ ხვდება."
    case "combo":
      return "7 დღით ერთდროულად აქტიურდება VIP + TOP + VIP MAX: განცხადება გამოჩნდება VIP რიგში, მიიღებს მაღალ კატალოგის პრიორიტეტს და მოხვდება მთავარი გვერდის Hero carousel-ში."
    case "banner_home":
      return "7 დღით განცხადება გამოჩნდება მთავარ გვერდზე დიდ სარეკლამო ბანერში, საიდანაც მომხმარებელი პირდაპირ განცხადების გვერდზე გადავა. ეს პაკეტი VIP/TOP სტატუსს ავტომატურად არ ამატებს."
    case "featured_home":
      return "მთავარი გვერდის Hero-ში გამორჩეული პოზიცია."
    default:
      return fallback || "—"
  }
}

export function boostProductBenefits(placement?: string | null) {
  switch (placement) {
    case "vip":
      return [
        "VIP ბეჯი განცხადების ბარათზე",
        "მთავარ გვერდზე „VIP განცხადებების“ ჰორიზონტალურ რიგში გამოჩენა",
        "VIP ფილტრსა და VIP დალაგებაში პრიორიტეტი",
      ]
    case "promoted":
      return [
        "TOP მონიშვნა განცხადების ბარათზე",
        "კატალოგსა და შესაბამის კატეგორიაში უფრო მაღალი პოზიცია",
        "ჩვეულებრივ განცხადებებზე მაღალი promotion პრიორიტეტი",
      ]
    case "combo":
      return [
        "VIP-ის ყველა უპირატესობა",
        "TOP პოზიცია კატალოგსა და შესაბამის კატეგორიებში",
        "მთავარი გვერდის Hero-ში VIP MAX პოზიცია",
        "VIP MAX ბეჯი განცხადების ბარათზე",
      ]
    case "banner_home":
      return [
        "მთავარი გვერდის დიდი სარეკლამო ბანერი",
        "ბანერიდან განცხადებაზე პირდაპირი გადასვლა",
        "7-დღიანი გამორჩეული განთავსება",
      ]
    case "featured_home":
      return ["მთავარი გვერდის Hero-ში გამორჩეული პოზიცია"]
    default:
      return []
  }
}

export function boostProductCta(placement?: string | null) {
  switch (placement) {
    case "vip": return "გააქტიურე VIP"
    case "promoted": return "აიყვანე TOP-ში"
    case "combo": return "გააქტიურე VIP MAX"
    case "banner_home": return "განათავსე ბანერზე"
    default: return "გააძლიერე განცხადება"
  }
}

export function activePromotionEndsAt(listing: PromotionState, placement?: string | null) {
  const state = promotionStateFromListing(listing)
  switch (placement) {
    case "vip": return state.isVip ? state.vipUntil : null
    case "promoted": return state.isPromoted ? state.promotedUntil : null
    case "featured_home": return state.isFeatured ? state.featuredUntil : null
    case "banner_home": return state.isHomeBanner ? state.homeBannerUntil : null
    case "combo": {
      if (!state.isVip || !state.isPromoted || !state.isFeatured) return null
      const values = [state.vipUntil, state.promotedUntil, state.featuredUntil].filter(Boolean) as Date[]
      return values.sort((left, right) => left.getTime() - right.getTime())[0] ?? null
    }
    default: return null
  }
}

export function buildSuggestedBoostReference(listingId: string, productId: string) {
  const listingPart = listingId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase() || "LIST"
  const productPart = productId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase() || "BOOST"
  return `SS-${listingPart}-${productPart}`
}

export function promotionBadgeClass(label?: string | null) {
  const value = String(label || "").toLowerCase()
  if (value.includes("max") || value.includes("გამორჩეული")) return "ui-pill-featured"
  if (value.includes("top")) return "ui-pill-promoted"
  if (value.includes("vip")) return "ui-pill-vip"
  return "ui-pill-soft"
}

/** Launch promotion: every seller can activate one free 7-day VIP. Disable with FIRST_FREE_VIP_ENABLED=false. */
export function isFirstFreeVipEnabled() {
  return process.env.FIRST_FREE_VIP_ENABLED !== "false"
}

export function firstFreeVipErrorFlash(message?: string | null) {
  const text = String(message ?? "")
  if (text.includes("promo_already_used")) return "free_vip_used"
  if (text.includes("listing_not_active")) return "free_vip_listing_inactive"
  if (text.includes("listing_not_found")) return "not_found"
  if (text.includes("promo_unavailable")) return "free_vip_unavailable"
  return "free_vip_failed"
}

/** Georgian text for the raw Flitt order status shown to sellers. */
export function flittStatusLabel(value?: string | null) {
  switch (String(value ?? "").trim().toLowerCase()) {
    case "created": return "გადახდის მოლოდინში"
    case "processing": return "მუშავდება"
    case "approved": return "დადასტურებული"
    case "declined": return "უარყოფილი"
    case "expired": return "ვადაგასული"
    case "reversed": return "თანხა დაბრუნებულია"
    default: return value || "—"
  }
}

/** Translates the fixed English reasons stored by payment code; other text stays as is. */
export function paymentFailureReasonLabel(value?: string | null) {
  switch (value) {
    case "Flitt status: reversed":
      return "თანხა სრულად დაბრუნდა და პაკეტი გაითიშა. ბარათზე ასახვის დრო ბანკზეა დამოკიდებული."
    case "Flitt payment attempt could not be initialized.":
      return "გადახდის დაწყება ვერ მოხერხდა. მოგვწერე მხარდაჭერაზე."
    case "Flitt checkout creation could not be confirmed. Manual reconciliation required.":
    case "Checkout creation could not be confirmed. Manual reconciliation required.":
      return "გადახდის გვერდის გახსნა ვერ დადასტურდა. შეკვეთას ვამოწმებთ."
    default: return value || ""
  }
}
