import { getProfileCompletion, type ProfileCompletionInput } from "@/lib/profile-completion"
import type { SellerReviewSummary } from "@/types/review"

export type SellerTrustProfile = ProfileCompletionInput & {
  created_at?: string | null
  is_seller_verified?: boolean | null
}

export type SellerTrustSignalKey =
  | "verified"
  | "phone"
  | "profile"
  | "reviews"
  | "sold"
  | "tenure"

export type SellerTrustSignalTone = "verified" | "positive" | "neutral"

export type SellerTrustSignal = {
  key: SellerTrustSignalKey
  label: string
  detail: string
  tone: SellerTrustSignalTone
}

function normalizeCount(value?: number | null) {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.floor(Number(value)))
}

type TrustTranslate = (text: string, vars?: Record<string, string | number>) => string
const identity: TrustTranslate = (text, vars) => text.replace(/\{(\w+)\}/g, (whole, key: string) => (vars && key in vars ? String(vars[key]) : whole))

export function formatSellerTenure(createdAt?: string | null, now = new Date(), t: TrustTranslate = identity) {
  if (!createdAt) return ""
  const created = new Date(createdAt)
  if (Number.isNaN(created.getTime()) || created.getTime() > now.getTime()) return ""

  const totalMonths = Math.max(
    0,
    (now.getUTCFullYear() - created.getUTCFullYear()) * 12
      + (now.getUTCMonth() - created.getUTCMonth()),
  )

  if (totalMonths < 1) return t("1 თვეზე ნაკლები")
  if (totalMonths < 12) return t("{n} თვე", { n: totalMonths })

  const years = Math.floor(totalMonths / 12)
  const remainingMonths = totalMonths % 12
  if (remainingMonths === 0) return t("{n} წელი", { n: years })
  return t("{years} წელი და {months} თვე", { years, months: remainingMonths })
}

export function getSellerTrustSignals({
  profile,
  soldListingsCount = 0,
  reviewSummary,
  now,
  t = identity,
}: {
  profile: SellerTrustProfile
  soldListingsCount?: number | null
  reviewSummary?: SellerReviewSummary | null
  now?: Date
  /** Optional translator; labels default to Georgian. */
  t?: TrustTranslate
}) {
  const signals: SellerTrustSignal[] = []
  const completion = getProfileCompletion(profile)
  const soldCount = normalizeCount(soldListingsCount)
  const reviewCount = normalizeCount(reviewSummary?.reviewCount)
  const averageScore = Number(reviewSummary?.averageScore)
  const tenure = formatSellerTenure(profile.created_at, now ?? new Date(), t)

  if (profile.is_seller_verified) {
    signals.push({
      key: "verified",
      label: t("დადასტურებული პროფილი"),
      detail: t("SamoSell-ის დადასტურება"),
      tone: "verified",
    })
  }

  const phoneItem = completion.items.find((item) => item.key === "phone")
  if (phoneItem?.complete) {
    signals.push({
      key: "phone",
      label: t("ტელეფონი მითითებულია"),
      detail: t("საკონტაქტო ნომერი პროფილშია"),
      tone: "positive",
    })
  }

  if (completion.percentage === 100) {
    signals.push({
      key: "profile",
      label: t("პროფილი 100% შევსებულია"),
      detail: t("სახელი, ფოტო, ქალაქი და ტელეფონი"),
      tone: "positive",
    })
  }

  if (reviewCount > 0 && Number.isFinite(averageScore)) {
    signals.push({
      key: "reviews",
      label: t("★ {score} · {count} შეფასება", { score: averageScore.toFixed(1), count: reviewCount }),
      detail: t("გაყიდულად მონიშნული განცხადებების შემდეგ მიღებული შეფასებები"),
      tone: "positive",
    })
  }

  if (soldCount > 0) {
    signals.push({
      key: "sold",
      label: t("{count} გაყიდულად მონიშნული ნივთი", { count: soldCount }),
      detail: t("გამყიდველის მიერ გაყიდულად მონიშნული განცხადებები"),
      tone: "positive",
    })
  }

  if (tenure) {
    signals.push({
      key: "tenure",
      label: t("SamoSell-ზე {tenure}", { tenure }),
      detail: t("ანგარიშის ასაკი"),
      tone: "neutral",
    })
  }

  return signals
}
