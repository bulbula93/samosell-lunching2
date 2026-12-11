"use client"

import { useId, useMemo, useState, type ReactNode } from "react"

export type SellerListingMeta = {
  id: string
  size: string | null
  price: number | null
  publishedAt: string | null
}

type SortMode = "newest" | "price_asc" | "price_desc"

const SORT_LABELS: Record<SortMode, string> = {
  newest: "ახალი ჯერ",
  price_asc: "იაფი ჯერ",
  price_desc: "ძვირი ჯერ",
}

function compareSizes(left: string, right: string) {
  const a = Number.parseFloat(left)
  const b = Number.parseFloat(right)
  if (Number.isFinite(a) && Number.isFinite(b)) return a - b
  const order = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"]
  const ia = order.indexOf(left.toUpperCase())
  const ib = order.indexOf(right.toUpperCase())
  if (ia !== -1 && ib !== -1) return ia - ib
  return left.localeCompare(right, "ka")
}

/**
 * Size filter and sort for a seller's listings. All of the seller's active listings are already
 * on the (cached) page, so this runs in the browser and adds no server work.
 */
export default function SellerListingsBrowser({
  items,
  cards,
  totalCount,
}: {
  items: SellerListingMeta[]
  cards: ReactNode[]
  totalCount: number
}) {
  const [size, setSize] = useState("")
  const [sort, setSort] = useState<SortMode>("newest")
  const sortId = useId()

  const sizes = useMemo(
    () => [...new Set(items.map((item) => item.size?.trim()).filter((value): value is string => Boolean(value)))].sort(compareSizes),
    [items],
  )

  const visible = useMemo(() => {
    const rows = items
      .map((item, index) => ({ item, card: cards[index] }))
      .filter(({ item }) => !size || item.size?.trim() === size)
    if (sort === "newest") {
      rows.sort((a, b) => new Date(b.item.publishedAt ?? 0).getTime() - new Date(a.item.publishedAt ?? 0).getTime())
    } else {
      const direction = sort === "price_asc" ? 1 : -1
      rows.sort((a, b) => direction * ((a.item.price ?? 0) - (b.item.price ?? 0)))
    }
    return rows
  }, [items, cards, size, sort])

  const showControls = items.length > 3

  return (
    <div>
      {showControls ? (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          {sizes.length > 1 ? (
            <div role="group" aria-label="ზომით ფილტრი" className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {["", ...sizes].map((value) => (
                <button
                  key={value || "all"}
                  type="button"
                  aria-pressed={size === value}
                  onClick={() => setSize(value)}
                  className={`inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition ${
                    size === value
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-white text-text hover:border-brand/40"
                  }`}
                >
                  {value ? `ზომა ${value}` : "ყველა ზომა"}
                </button>
              ))}
            </div>
          ) : null}
          <label htmlFor={sortId} className="sr-only">დალაგება</label>
          <select
            id={sortId}
            value={sort}
            onChange={(event) => setSort(event.target.value as SortMode)}
            className="ui-input !min-h-11 !w-auto shrink-0 rounded-full !py-0 text-sm font-semibold"
          >
            {(Object.keys(SORT_LABELS) as SortMode[]).map((value) => (
              <option key={value} value={value}>{SORT_LABELS[value]}</option>
            ))}
          </select>
          {size ? (
            <span className="text-sm text-text-soft" aria-live="polite">{visible.length} / {totalCount}</span>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4 lg:gap-6">
        {visible.map(({ item, card }) => (
          <div key={item.id} className="contents">{card}</div>
        ))}
      </div>
    </div>
  )
}
