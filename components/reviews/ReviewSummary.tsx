import ReviewStars from "@/components/reviews/ReviewStars"
import { formatReviewScore, reviewCopy } from "@/lib/reviews"
import type { SellerReviewSummary } from "@/types/review"
import { getServerI18n } from "@/lib/i18n/server"

export default function ReviewSummary({
  summary,
  compact = false,
}: {
  summary: SellerReviewSummary
  compact?: boolean
}) {
  const { t } = getServerI18n()
  if (!summary.reviewCount || summary.averageScore === null) return null

  const formattedScore = formatReviewScore(summary.averageScore)

  return (
    <div className={`flex flex-wrap items-center gap-2 ${compact ? "text-xs" : "text-sm"}`}>
      <ReviewStars
        score={summary.averageScore}
        label={t("საშუალო შეფასება {score}, 5-დან", { score: formattedScore })}
        sizeClassName={compact ? "text-sm" : "text-lg"}
      />
      <strong className="text-text">{formattedScore}</strong>
      <span className="text-text-soft">
        ({summary.reviewCount} {t(reviewCopy.reviewsCount)})
      </span>
    </div>
  )
}
