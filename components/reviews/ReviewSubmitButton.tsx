"use client"

import { useFormStatus } from "react-dom"
import { reviewCopy } from "@/lib/reviews"
import { useI18n } from "@/components/i18n/LocaleProvider"

export default function ReviewSubmitButton({ isUpdate }: { isUpdate: boolean }) {
  const { t } = useI18n()
  const { pending } = useFormStatus()

  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      aria-live="polite"
      className="ui-btn-primary min-h-11 w-full disabled:cursor-wait disabled:opacity-60 sm:w-auto"
    >
      {pending ? t(reviewCopy.pending) : isUpdate ? t(reviewCopy.update) : t(reviewCopy.submit)}
    </button>
  )
}
