import Link from "next/link"
import type { ReactNode } from "react"
import MarketplaceProductCard from "@/components/listings/MarketplaceProductCard"
import CatalogEngagementObserver from "@/components/listings/CatalogEngagementObserver"
import { ka } from "@/lib/i18n/ka"
import type { CatalogListing } from "@/types/marketplace"

const GRID = "grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-7 lg:grid-cols-4 xl:grid-cols-5"
/** 12 fills whole rows at 2, 3 and 4 columns (10 at 5 columns, see MID_SLOT_CLASS). */
export const MID_SLOT_AFTER = 12
/** Grid-item classes for the mid slot: CSS order 23 = after card 12, 19 = after card 10 (xl, 5 columns). */
export const MID_SLOT_CLASS = "col-span-full order-[23] xl:order-[19] py-2 sm:py-3"

export default function CatalogResultsGrid({
  listings,
  currentPath,
  favoriteIds,
  searchId = null,
  emptyState,
  midSlot,
}: {
  listings: CatalogListing[]
  currentPath: string
  favoriteIds: string[]
  searchId?: string | null
  /** Category-specific empty state (new landing pages without filters). */
  emptyState?: { title: string; description: string; ctaHref: string; ctaLabel: string }
  /** Grid item (use MID_SLOT_CLASS) shown after the first row-aligned block of cards; must hide itself when empty. */
  midSlot?: ReactNode
}) {
  if (listings.length === 0 && emptyState) {
    return (
      <div role="status" className="ui-card border-dashed px-6 py-10 text-center sm:py-14">
        <h2 className="text-xl font-black text-text sm:text-2xl">{emptyState.title}</h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-text-soft">{emptyState.description}</p>
        <Link prefetch={false} href={emptyState.ctaHref} className="ui-btn-primary mt-6">{emptyState.ctaLabel}</Link>
      </div>
    )
  }

  if (listings.length === 0) {
    return (
      <div role="status" className="ui-card border-dashed px-6 py-14 text-center sm:py-20">
        <div aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-2xl text-brand">⌕</div>
        <h2 className="mt-5 text-2xl font-black text-text">{ka.catalog.emptyTitle}</h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-text-soft">{ka.catalog.emptyDescription}</p>
        <Link href="/catalog" className="ui-btn-primary mt-7">{ka.catalog.clear}</Link>
      </div>
    )
  }

  const showMid = Boolean(midSlot) && listings.length > MID_SLOT_AFTER

  return (
    <CatalogEngagementObserver>
      {/* One grid; cards get even CSS order values and the mid slot an odd one, so the
          full-width slot lands on a row boundary: after 12 cards at 2/3/4 columns, after
          10 at 5 columns (xl). The slot must be a grid item that hides itself when empty. */}
      <div className={GRID}>
        {listings.map((item, index) => (
          <div key={item.id} data-catalog-listing-id={item.id} data-catalog-position={index + 1} className="min-w-0" style={showMid ? { order: index * 2 } : undefined}>
            <MarketplaceProductCard
              item={item}
              currentPath={currentPath}
              isFavorited={favoriteIds.includes(item.id)}
              searchId={searchId}
              imageLoading={index === 0 ? "eager" : "lazy"}
            />
          </div>
        ))}
        {showMid ? midSlot : null}
      </div>
    </CatalogEngagementObserver>
  )
}
