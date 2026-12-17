"use client"

import { useState, type FormEvent } from "react"
import { formatPrice } from "@/lib/listings"
import { normalizeOfferAmount, quickOfferAmounts } from "@/lib/offers"

/** Amount field with one-tap discounts; shared by every place where a price can be offered. */
export default function OfferAmountForm({
  id,
  price,
  currency,
  label,
  submitLabel,
  belowPriceOnly = false,
  onSubmit,
}: {
  id: string
  price: number
  currency: string
  label: string
  submitLabel: string
  /** A discount has to be lower than the price; an offer may equal it. */
  belowPriceOnly?: boolean
  onSubmit: (amount: number) => Promise<{ ok: boolean; message: string }>
}) {
  const [value, setValue] = useState("")
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const amount = normalizeOfferAmount(value)
    if (amount === null || amount > price || (belowPriceOnly && amount === price)) {
      setResult({
        ok: false,
        message: belowPriceOnly
          ? `შეიყვანე ${formatPrice(price, currency)}-ზე ნაკლები თანხა.`
          : `შეიყვანე თანხა, მაქსიმუმ ${formatPrice(price, currency)}.`,
      })
      return
    }
    setPending(true)
    setResult(null)
    try {
      const next = await onSubmit(amount)
      setResult(next)
      if (next.ok) setValue("")
    } catch {
      setResult({ ok: false, message: "კავშირი შეწყდა. შეამოწმე ინტერნეტი და სცადე ხელახლა." })
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor={id} className="text-sm font-black text-text">{label}</label>
      <p className="mt-1 text-xs leading-5 text-text-soft">განცხადების ფასი: {formatPrice(price, currency)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {quickOfferAmounts(price).map((item) => (
          <button
            key={item.percent}
            type="button"
            disabled={pending}
            aria-pressed={value === String(item.amount)}
            onClick={() => { setValue(String(item.amount)); setResult(null) }}
            className="min-h-11 rounded-full border border-line bg-white px-3 py-2 text-xs font-bold text-text transition hover:border-brand/35 hover:bg-brand-soft aria-pressed:border-brand aria-pressed:bg-brand-soft disabled:opacity-50"
          >
            {formatPrice(item.amount, currency)} <span className="font-normal text-text-soft">−{item.percent}%</span>
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          maxLength={11}
          value={value}
          onChange={(event) => { setValue(event.target.value); setResult(null) }}
          aria-invalid={result?.ok === false}
          aria-describedby={`${id}-feedback`}
          placeholder="თანხა ₾"
          className="ui-input min-w-0 flex-1"
        />
        <button type="submit" disabled={pending || !value.trim()} className="ui-btn-primary shrink-0">
          {pending ? "იგზავნება…" : submitLabel}
        </button>
      </div>
      <p
        id={`${id}-feedback`}
        role={result && !result.ok ? "alert" : "status"}
        className={result ? `mt-2 text-sm font-semibold ${result.ok ? "text-brand" : "text-red-700"}` : "sr-only"}
      >
        {result?.message ?? ""}
      </p>
    </form>
  )
}
