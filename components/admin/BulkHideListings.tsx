"use client"

import { useRef, useState, type ReactNode } from "react"
import { useFormStatus } from "react-dom"
import { adminBulkHideListingsAction } from "@/app/admin/actions"

function ConfirmButtons({ count, onCancel }: { count: number; onCancel: () => void }) {
  const { pending } = useFormStatus()
  return (
    <>
      <button type="button" onClick={onCancel} disabled={pending} className="ui-btn-secondary min-h-11 disabled:opacity-60">
        გაუქმება
      </button>
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-full bg-red-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "იმალება…" : `დიახ, დამალე ${count}`}
      </button>
    </>
  )
}

/** Wraps the server-rendered list; its checkboxes join the form below through their `form` attribute. */
export default function BulkHideListings({
  q,
  status,
  selectableCount,
  children,
}: {
  q: string
  status: string
  selectableCount: number
  children: ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState({ count: 0, vip: 0 })
  const [confirming, setConfirming] = useState(false)

  const boxes = () =>
    Array.from(root.current?.querySelectorAll<HTMLInputElement>('input[name="listingIds"]') ?? [])

  function sync() {
    const checked = boxes().filter((box) => box.checked)
    setSelected({ count: checked.length, vip: checked.filter((box) => box.dataset.vip === "true").length })
    // A changed selection always needs a fresh confirmation.
    setConfirming(false)
  }

  function setAll(checked: boolean) {
    for (const box of boxes()) box.checked = checked
    sync()
  }

  return (
    <div
      ref={root}
      onChange={(event) => {
        if ((event.target as unknown as HTMLInputElement).name === "listingIds") sync()
      }}
    >
      {children}

      {selectableCount > 0 ? (
        <form
          id="admin-bulk-hide"
          action={adminBulkHideListingsAction}
          aria-label="მონიშნული განცხადებების დამალვა"
          className="ui-card sticky bottom-[calc(var(--mobile-nav-offset,0px)+0.5rem+env(safe-area-inset-bottom))] md:bottom-4 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 p-4 shadow-lg"
        >
          <input type="hidden" name="q" value={q} />
          <input type="hidden" name="status" value={status} />
          <div aria-live="polite" className="text-sm font-semibold text-text">
            {confirming ? `დავმალო ${selected.count} განცხადება?` : `მონიშნულია: ${selected.count}`}
            {selected.vip > 0 ? (
              <span className="block text-xs text-red-700">მათ შორის VIP: {selected.vip}. ჯერ გადაამოწმე გადახდა.</span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {confirming ? (
              <ConfirmButtons count={selected.count} onCancel={() => setConfirming(false)} />
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setAll(selected.count < selectableCount)}
                  className="ui-btn-secondary min-h-11"
                >
                  {selected.count < selectableCount ? `ყველას მონიშვნა (${selectableCount})` : "მონიშვნის მოხსნა"}
                </button>
                <button
                  type="button"
                  disabled={selected.count === 0}
                  onClick={() => setConfirming(true)}
                  className="min-h-11 rounded-full border border-red-200 bg-red-50 px-5 py-3 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  მონიშნულების დამალვა
                </button>
              </>
            )}
          </div>
        </form>
      ) : null}
    </div>
  )
}
