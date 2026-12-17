import Link from "next/link"
import ListingStatusBadge from "@/components/dashboard/ListingStatusBadge"
import DeleteListingInlineButton from "@/components/dashboard/DeleteListingInlineButton"
import FavoriteOfferControl from "@/components/dashboard/FavoriteOfferControl"
import ListingStatusControl from "@/components/dashboard/ListingStatusControl"
import SmartImage from "@/components/shared/SmartImage"
import { activePromotionBadges, formatDateOnly } from "@/lib/boosts"
import { listingPriceLabel } from "@/lib/listings"
import type { ListingStatus } from "@/lib/my-listings"
import { deleteListingAction } from "@/app/dashboard/listings/actions"

export type ListingManagementItem = {
  id: string
  public_id: string
  title: string
  slug: string
  price: number | string
  currency: string
  sale_type?: string | null
  status: ListingStatus
  created_at: string
  updated_at: string
  cover_image_url: string | null
  is_vip: boolean
  is_promoted?: boolean
  is_featured?: boolean
  vip_until?: string | null
  promoted_until?: string | null
  featured_until?: string | null
  featured_slot?: number | null
}

const DETAIL_VISIBLE_STATUSES = new Set<ListingStatus>(["active", "reserved", "sold"])

export default function ListingManagementCard({ item, filter, freeVipEligible = false, interestedCount = 0 }: { item: ListingManagementItem; filter?: string; freeVipEligible?: boolean; interestedCount?: number }) {
  const promotionBadges = activePromotionBadges(item)
  const canOpenDetail = DETAIL_VISIBLE_STATUSES.has(item.status)
  const canPromote = item.status === "active"

  return (
    <article className="ui-card overflow-hidden">
      <div className="grid gap-0 sm:grid-cols-[180px_minmax(0,1fr)] lg:grid-cols-[210px_minmax(0,1fr)]">
        <div className="relative aspect-[4/3] min-h-44 bg-surface-alt sm:aspect-auto sm:min-h-full">
          <SmartImage
            src={item.cover_image_url}
            alt={`${item.title} — მთავარი ფოტო`}
            wrapperClassName="absolute inset-0 h-full w-full"
            sizes="(max-width: 639px) 100vw, 210px"
            fallbackLabel="სურათი არ არის"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-5 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <ListingStatusBadge status={item.status} />
                {promotionBadges.map((badge) => (
                  <span key={badge} className="ui-pill-vip-soft">
                    {badge}
                  </span>
                ))}
              </div>
              <h2 className="mt-3 line-clamp-2 break-words text-lg font-black leading-7 text-text sm:text-xl">
                {item.title}
              </h2>
              <p className="mt-1 text-lg font-black text-brand">
                {listingPriceLabel(item.price, item.currency, item.sale_type)}
              </p>
              <p className="mt-1 text-xs font-bold tracking-wide text-text-soft">
                ნივთის ID: <span className="text-text">{item.public_id}</span>
              </p>
              <p className="mt-2 text-xs leading-5 text-text-soft">
                განახლდა: {formatDateOnly(item.updated_at)} · შეიქმნა: {formatDateOnly(item.created_at)}
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              {canOpenDetail ? (
                <Link href={`/listing/${item.slug}`} className="ui-btn-secondary">
                  ნახვა
                </Link>
              ) : null}
              {canPromote ? (
                <Link
                  href={`/dashboard/listings/${item.id}/promote`}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-black text-amber-900 transition hover:border-amber-400 hover:bg-amber-100"
                >
                  {freeVipEligible ? "★ გახადე VIP · პირველი უფასოა" : "★ VIP პაკეტების ნახვა"}
                </Link>
              ) : null}
              <Link href={`/dashboard/listings/${item.id}/edit`} className="ui-btn-primary">
                რედაქტირება
              </Link>
              <DeleteListingInlineButton
                listingId={item.id}
                listingTitle={item.title}
                filter={filter}
                action={deleteListingAction}
              />
            </div>
          </div>

          {item.status === "active" ? (
            <FavoriteOfferControl listingId={item.id} price={Number(item.price)} currency={item.currency} count={interestedCount} />
          ) : null}

          <div className="border-t border-line pt-4">
            <ListingStatusControl
              key={`${item.status}-${item.updated_at}`}
              listingId={item.id}
              listingTitle={item.title}
              status={item.status}
              updatedAt={item.updated_at}
            />
          </div>
        </div>
      </div>
    </article>
  )
}
