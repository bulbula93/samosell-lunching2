"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"
import { refreshPublicProfileAction } from "@/app/dashboard/profile/actions"
import { isValidSellerPhone, normalizeSellerPhone, SELLER_PHONE_MAX_LENGTH } from "@/lib/phone"
import { createClient } from "@/lib/supabase/client"

export default function ProfilePhoneRequiredCard({ userId }: { userId?: string }) {
  const router = useRouter()
  const [phone, setPhone] = useState("")
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !userId) return
    const normalized = normalizeSellerPhone(phone)
    if (!isValidSellerPhone(normalized)) {
      setError("ჩაწერე მოქმედი ტელეფონის ნომერი, მაგალითად +995 555 12 34 56")
      return
    }
    setSaving(true)
    setError("")
    try {
      const { data, error: saveError } = await createClient()
        .from("profiles")
        .update({ store_phone: normalized })
        .eq("id", userId)
        .select("id")
        .single()
      if (saveError || data?.id !== userId) throw new Error("Profile was not updated")
      try { await refreshPublicProfileAction() } catch { /* public cache also expires on its own */ }
      router.refresh()
    } catch {
      setError("ნომერი ვერ შეინახა. სცადე ხელახლა ან გახსენი პროფილის რედაქტირება.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="ui-card mx-auto w-full max-w-5xl p-6 sm:p-8" role="alert">
      <div className="max-w-2xl">
        <p className="ui-eyebrow">საკონტაქტო ინფორმაცია</p>
        <h1 className="mt-2 text-2xl font-black tracking-tight text-text sm:text-3xl">
          ტელეფონის ნომერი სავალდებულოა
        </h1>
        <p className="mt-3 text-sm leading-7 text-text-soft sm:text-base">
          ეს ნომერი განცხადებაზე ყველას დაუჩანდება, ვისაც გამყიდველთან დაკავშირება უნდება. ჩაწერე და გააგრძელე — ფორმა აქვე გაიხსნება.
        </p>
      </div>
      {userId ? (
        <form onSubmit={save} className="mt-5 flex max-w-xl flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <label htmlFor="required-seller-phone" className="sr-only">ტელეფონის ნომერი</label>
            <input
              id="required-seller-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={SELLER_PHONE_MAX_LENGTH}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "required-seller-phone-error" : undefined}
              placeholder="+995 555 12 34 56"
              className="h-12 w-full rounded-2xl border border-neutral-300 bg-white px-4 text-[16px] outline-none focus:border-brand/45 focus:ring-4 focus:ring-[#dff5ef]"
            />
            {error ? <p id="required-seller-phone-error" className="mt-2 text-sm font-semibold text-red-700">{error}</p> : null}
          </div>
          <button type="submit" disabled={saving} className="ui-btn-primary shrink-0 text-center disabled:opacity-60">
            {saving ? "ინახება..." : "შენახვა და გაგრძელება"}
          </button>
        </form>
      ) : (
        <Link href="/dashboard/profile" className="ui-btn-primary mt-5 inline-flex text-center">პროფილის რედაქტირება</Link>
      )}
    </section>
  )
}
