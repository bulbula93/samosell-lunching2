"use client"

import { useState } from "react"
import { saveSizePreferencesAction } from "@/app/dashboard/profile/size-actions"
import { clearRecommendationCache } from "@/components/listings/RecommendedForYouRail"
import { MAX_SIZE_PREFERENCES, type sizePreferenceOptions } from "@/lib/size-preferences"

export default function SizePreferencesCard({ groups, initialSizes, expanded = false }: {
  groups: ReturnType<typeof sizePreferenceOptions>
  initialSizes: string[]
  expanded?: boolean
}) {
  const [sizes, setSizes] = useState(initialSizes)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)
  const full = sizes.length >= MAX_SIZE_PREFERENCES

  function toggle(value: string) {
    setResult(null)
    setSizes((current) => current.includes(value) ? current.filter((item) => item !== value) : [...current, value])
  }

  async function save() {
    setPending(true)
    try {
      const next = await saveSizePreferencesAction(sizes)
      setResult(next)
      if (next.ok) clearRecommendationCache()
    } catch {
      setResult({ ok: false, message: "კავშირი შეწყდა. სცადე ხელახლა." })
    } finally {
      setPending(false)
    }
  }

  return (
    <details id="my-sizes" className="ui-card mt-6 p-5" open={expanded || undefined}>
      <summary className="cursor-pointer text-lg font-black text-brand">ჩემი ზომები{initialSizes.length > 0 ? ` (${initialSizes.length})` : ""}</summary>
      <p className="mt-2 text-sm leading-6 text-text-soft">
        აირჩიე ზომები და შეინახე. კატალოგში „ჩემი ზომა“ შენს ზომებს გაფილტრავს. მხოლოდ შენ ხედავ შენს არჩევანს. თუ პერსონალიზაცია ჩართული გაქვს, ზომებს რეკომენდაციებისთვისაც გამოვიყენებთ.
      </p>
      <div className="mt-4 grid gap-5">
        {groups.map((group) => (
          <fieldset key={group.type}>
            <legend className="text-sm font-bold text-text">{group.label}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {group.options.map((option) => {
                const selected = sizes.includes(option.value)
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    disabled={pending || (full && !selected)}
                    onClick={() => toggle(option.value)}
                    className={`min-h-11 min-w-11 rounded-xl border px-3 py-2 text-sm font-bold transition disabled:opacity-40 ${selected ? "border-brand bg-brand text-white" : "border-line bg-white text-text hover:border-brand/40"}`}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" disabled={pending} onClick={() => void save()} className="ui-btn-primary">{pending ? "ინახება…" : "ზომების შენახვა"}</button>
        {result ? <p role={result.ok ? "status" : "alert"} className={`text-sm font-semibold ${result.ok ? "text-brand" : "text-red-700"}`}>{result.message}</p> : null}
      </div>
    </details>
  )
}
