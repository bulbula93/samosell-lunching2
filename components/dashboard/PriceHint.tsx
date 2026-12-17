"use client"

import { useEffect, useState } from "react"
import { getPriceHintAction } from "@/app/dashboard/listings/price-hint-action"
import { formatPrice } from "@/lib/listings"
import type { PriceHint as Hint } from "@/lib/price-hint"

/** Asking prices of comparable live listings. Renders nothing when there are too few. */
export default function PriceHint({ title, categorySlug, condition, brandName, onPick }: {
  title: string
  categorySlug: string
  condition: string
  brandName?: string
  onPick: (price: string) => void
}) {
  const [hint, setHint] = useState<Hint | null>(null)

  useEffect(() => {
    let cancelled = false
    getPriceHintAction({ title, categorySlug, condition, brandName })
      .then((next) => { if (!cancelled) setHint(next) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [title, categorySlug, condition, brandName])

  if (!hint) return null
  return (
    <div role="status" className="mt-3 rounded-2xl border border-brand/20 bg-brand-soft/30 p-4 text-sm leading-6 text-text">
      <p className="font-bold">
        მსგავსი განცხადებების ფასი: {hint.low === hint.high ? formatPrice(hint.low, "GEL") : `${formatPrice(hint.low, "GEL")} – ${formatPrice(hint.high, "GEL")}`}
      </p>
      <p className="text-xs leading-5 text-text-soft">
        {hint.basis} · {hint.count} აქტიური განცხადება. ეს გამყიდველების მითითებული ფასებია, არა გაყიდვის ფასი.
      </p>
      <button type="button" onClick={() => onPick(String(hint.median))} className="mt-2 min-h-11 rounded-full border border-line bg-white px-4 py-2 text-xs font-bold text-brand transition hover:bg-brand-soft">
        გამოიყენე შუა ფასი: {formatPrice(hint.median, "GEL")}
      </button>
    </div>
  )
}
