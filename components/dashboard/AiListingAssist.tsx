"use client"

import { useState } from "react"
import type { AiListingSuggestion } from "@/lib/ai-listing-assist"
import { prepareListingImageForUpload } from "@/lib/listing-image-compression"

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024

type Status = "idle" | "loading" | "done" | "error"

function readAsDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ""))
    reader.onerror = () => reject(reader.error ?? new Error("read_failed"))
    reader.readAsDataURL(file)
  })
}

function errorMessage(code: string, serverMessage?: string) {
  switch (code) {
    case "ai_disabled":
      return "AI დამხმარე დროებით მიუწვდომელია. შეავსე ველები ხელით."
    case "rate_limited":
      return serverMessage || "ძალიან ბევრი მოთხოვნა იყო. სცადე ცოტა ხანში."
    case "invalid_image":
    case "image_too_large":
      return "ფოტო ძალიან დიდია ან ფორმატი არ არის მხარდაჭერილი. სცადე JPEG, PNG ან WEBP."
    case "empty_result":
      return "ფოტოდან ნივთი ვერ ამოვიცანი. სცადე უფრო მკაფიო ფოტო."
    case "not_authenticated":
      return "სესია ამოიწურა. თავიდან შედი ანგარიშზე."
    default:
      return "AI დამხმარემ ვერ უპასუხა. სცადე ხელახლა ან შეავსე ველები ხელით."
  }
}

type Props = {
  file: File | null
  disabled?: boolean
  onApply: (suggestion: AiListingSuggestion) => number
}

export default function AiListingAssist({ file, disabled = false, onApply }: Props) {
  const [status, setStatus] = useState<Status>("idle")
  const [message, setMessage] = useState("")

  async function handleClick() {
    if (!file || status === "loading") return
    setStatus("loading")
    setMessage("")

    try {
      const prepared = await prepareListingImageForUpload(file, { maxDimension: 1024, quality: 0.8, minBytesToCompress: 0 })
      if (!ACCEPTED_TYPES.has(prepared.type) || prepared.size > MAX_UPLOAD_BYTES) {
        setStatus("error")
        setMessage(errorMessage("invalid_image"))
        return
      }

      const response = await fetch("/api/listings/ai-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: await readAsDataUrl(prepared) }),
      })
      const payload = (await response.json().catch(() => ({}))) as {
        suggestion?: AiListingSuggestion
        error?: string
        message?: string
      }

      if (!response.ok || !payload.suggestion) {
        setStatus("error")
        setMessage(errorMessage(payload.error ?? "provider_error", payload.message))
        return
      }

      const filled = onApply(payload.suggestion)
      setStatus("done")
      setMessage(
        filled > 0
          ? `AI-მ შეავსო ${filled} ველი. შემდეგ ეტაპზე გადაამოწმე და საჭიროების შემთხვევაში შეცვალე.`
          : "შენ მიერ უკვე შევსებულ ველებს არ შევეხე. ცარიელი ველი აღარ დარჩა.",
      )
    } catch {
      setStatus("error")
      setMessage(errorMessage("provider_error"))
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-brand/25 bg-brand-soft/30 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-black text-text">შეავსე ველები მთავარი ფოტოდან</p>
          <p className="mt-1 text-xs leading-5 text-text-soft">
            AI გადახედავს პირველ ფოტოს და შემოგთავაზებს სათაურს, აღწერას, კატეგორიას და მახასიათებლებს. შენ მიერ შევსებულ ველებს არ შეცვლის.
          </p>
        </div>
        <button
          type="button"
          onClick={handleClick}
          disabled={disabled || !file || status === "loading"}
          aria-busy={status === "loading"}
          className="ui-btn-primary min-h-11 shrink-0 disabled:opacity-50"
        >
          {status === "loading" ? "ვაანალიზებ ფოტოს…" : status === "done" ? "თავიდან შევსება" : "AI-ით შევსება"}
        </button>
      </div>
      {message ? (
        <p
          role={status === "error" ? "alert" : "status"}
          className={`mt-3 text-xs font-semibold leading-5 ${status === "error" ? "text-red-700" : "text-brand"}`}
        >
          {message}
        </p>
      ) : null}
    </div>
  )
}
