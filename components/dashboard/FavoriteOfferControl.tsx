"use client"

import { useState } from "react"
import { sendFavoriteOffersAction } from "@/app/dashboard/chats/commerce-actions"
import OfferAmountForm from "@/components/listings/OfferAmountForm"

export default function FavoriteOfferControl({ listingId, price, currency, count }: {
  listingId: string
  price: number
  currency: string
  count: number
}) {
  // Keep the confirmation on screen after the refreshed count drops to zero.
  const [sentMessage, setSentMessage] = useState("")
  if (sentMessage) return <p role="status" className="rounded-2xl bg-brand-soft/40 p-4 text-sm font-semibold text-brand">{sentMessage}</p>
  if (count <= 0) return null

  return (
    <details className="rounded-2xl border border-brand/20 bg-brand-soft/25 p-4">
      <summary className="min-h-6 cursor-pointer text-sm font-black text-brand">
        ♥ {count} ადამიანს მოეწონა — შესთავაზე ფასდაკლება
      </summary>
      <div className="mt-4">
        <OfferAmountForm
          id={`favorite-offer-${listingId}`}
          price={price}
          currency={currency}
          label="ფასი მათთვის"
          submitLabel="გაგზავნა"
          belowPriceOnly
          onSubmit={async (amount) => {
            const result = await sendFavoriteOffersAction({ listingId, amount })
            if (result.ok) setSentMessage(result.message)
            return result
          }}
        />
        <p className="mt-2 text-xs leading-5 text-text-soft">
          თითო ადამიანს ამ ნივთზე მხოლოდ ერთხელ გაეგზავნება და 7 დღე იმოქმედებს. საჯარო ფასი არ იცვლება. ვინც პირველი მიიღებს, ნივთი მისთვის დაიჯავშნება.
        </p>
      </div>
    </details>
  )
}
