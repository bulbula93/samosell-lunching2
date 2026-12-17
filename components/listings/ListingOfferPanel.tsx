"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { makeListingOfferAction, respondFavoriteOfferAction } from "@/app/dashboard/chats/commerce-actions"
import OfferAmountForm from "@/components/listings/OfferAmountForm"
import { formatPrice } from "@/lib/listings"

export type ViewerFavoriteOffer = { id: string; amount: number; expires_at: string }

const OFFER_PARAM = "offer"

export default function ListingOfferPanel({
  listingId,
  listingSlug,
  price,
  currency,
  isAuthenticated,
  favoriteOffer = null,
}: {
  listingId: string
  listingSlug: string
  price: number
  currency: string
  isAuthenticated: boolean
  favoriteOffer?: ViewerFavoriteOffer | null
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [requestId, setRequestId] = useState("")
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")

  function openForm() {
    setRequestId(crypto.randomUUID())
    setOpen(true)
  }

  useEffect(() => {
    // A guest who tapped the button and signed in comes back with ?offer=1.
    const url = new URL(window.location.href)
    if (!isAuthenticated || url.searchParams.get(OFFER_PARAM) !== "1") return
    url.searchParams.delete(OFFER_PARAM)
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
    queueMicrotask(openForm)
  }, [isAuthenticated])

  async function respond(action: "accept" | "decline") {
    if (!favoriteOffer || busy) return
    setBusy(action)
    setError("")
    try {
      const result = await respondFavoriteOfferAction({ offerId: favoriteOffer.id, listingSlug, action })
      if (!result.ok) setError(result.message)
      else if (result.openChatId) router.push(`/dashboard/chats/${result.openChatId}`)
      else router.refresh()
    } catch {
      setError("კავშირი შეწყდა. შეამოწმე ინტერნეტი და სცადე ხელახლა.")
    } finally {
      setBusy("")
    }
  }

  const panelId = `listing-offer-${listingId}`
  return (
    <div className="mt-4">
      {favoriteOffer ? (
        <section aria-label="გამყიდველის შეთავაზება" className="mb-3 rounded-2xl border border-brand/25 bg-brand-soft/40 p-4">
          <p className="text-sm font-black text-text">გამყიდველი გთავაზობს {formatPrice(favoriteOffer.amount, currency)}</p>
          <p className="mt-1 text-xs leading-5 text-text-soft">
            ფასი: {formatPrice(price, currency)} · მოქმედებს {new Intl.DateTimeFormat("ka-GE", { day: "numeric", month: "long", timeZone: "Asia/Tbilisi" }).format(new Date(favoriteOffer.expires_at))}-მდე.
            მიღებისას ნივთი შენთვის დაიჯავშნება.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={Boolean(busy)} onClick={() => void respond("accept")} className="ui-btn-primary">
              {busy === "accept" ? "მუშავდება…" : "მიღება"}
            </button>
            <button type="button" disabled={Boolean(busy)} onClick={() => void respond("decline")} className="ui-btn-secondary">
              {busy === "decline" ? "მუშავდება…" : "არა, გმადლობ"}
            </button>
          </div>
          {error ? <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{error}</p> : null}
        </section>
      ) : null}

      {!isAuthenticated ? (
        <a
          href={`/login?next=${encodeURIComponent(`/listing/${listingSlug}?${OFFER_PARAM}=1`)}`}
          rel="nofollow"
          className="ui-btn-secondary min-h-12 w-full"
        >
          შესთავაზე ფასი
        </a>
      ) : (
        <>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => (open ? setOpen(false) : openForm())}
            className="ui-btn-secondary min-h-12 w-full"
          >
            შესთავაზე ფასი
          </button>
          {open ? (
            <div id={panelId} className="mt-3 rounded-2xl border border-line bg-surface-alt p-4">
              <OfferAmountForm
                id={`${panelId}-amount`}
                price={price}
                currency={currency}
                label="რამდენს სთავაზობ?"
                submitLabel="გაგზავნა"
                onSubmit={async (amount) => {
                  const result = await makeListingOfferAction({ listingId, listingSlug, amount, clientRequestId: requestId })
                  if (result.ok && result.openChatId) router.push(`/dashboard/chats/${result.openChatId}`)
                  return result
                }}
              />
              <p className="mt-2 text-xs leading-5 text-text-soft">გამყიდველი პასუხს ჩატში მოგწერს. შეთავაზება ყიდვას არ გავალდებულებს.</p>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
