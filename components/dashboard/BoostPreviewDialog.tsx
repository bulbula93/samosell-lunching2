"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

/**
 * "Preview" button for a boost package. The preview itself is rendered on the
 * server (children) with the real site components; this only opens and closes
 * a native modal dialog around it.
 */
export default function BoostPreviewDialog({ packageName, children }: { packageName: string; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal?.()
    if (!open && dialog.open) dialog.close?.()
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ui-btn-secondary gap-1.5"
        aria-haspopup="dialog"
        data-boost-preview-open
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        Preview
      </button>
      <dialog
        ref={dialogRef}
        aria-label={`${packageName} — როგორ გამოჩნდება შენი განცხადება`}
        onClose={() => setOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) setOpen(false) }}
        className="m-auto max-h-[92dvh] w-[min(1100px,calc(100vw-1rem))] overflow-hidden rounded-[1.5rem] border border-line bg-bg p-0 text-text shadow-2xl backdrop:bg-black/55"
      >
        {open ? (
          <div className="flex max-h-[92dvh] flex-col">
            <div className="flex items-start justify-between gap-4 border-b border-line bg-white px-5 py-4">
              <div>
                <div className="ui-eyebrow">Preview · {packageName}</div>
                <p className="mt-1 text-sm text-text-soft">ასე გამოჩნდება შენი განცხადება საიტზე პაკეტის გააქტიურების შემდეგ.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-white text-lg font-bold text-text hover:bg-surface-alt" aria-label="დახურვა" data-boost-preview-close>
                ×
              </button>
            </div>
            <div className="overflow-y-auto">{children}</div>
          </div>
        ) : null}
      </dialog>
    </>
  )
}
