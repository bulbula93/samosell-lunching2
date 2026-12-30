import Link from "next/link"
import type { OwnDuplicate } from "@/lib/listing-duplicates"

type Props = {
  duplicate: OwnDuplicate
  disabled?: boolean
  /** Called before the form submits again with the duplicate confirmed. */
  onConfirm: () => void
}

/** Shown when the seller already has a listing that looks like this one. */
export default function DuplicateListingNotice({ duplicate, disabled, onConfirm }: Props) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="duplicate-listing-notice">
      <Link href={`/dashboard/listings/${duplicate.id}/edit`} className="ui-btn-secondary">
        ძველი განცხადების შეცვლა
      </Link>
      <button type="submit" disabled={disabled} onClick={onConfirm} className="ui-btn-primary">
        მაინც დამატება
      </button>
    </div>
  )
}
