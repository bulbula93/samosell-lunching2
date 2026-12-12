"use client"

import { useState } from "react"
import ModerationSubmitButton from "./ModerationSubmitButton"

type Props = {
  kind: "listing" | "user" | "story"
  id: string
  status: string
  target: string
}

export default function ModerationDecision({ kind, id, status, target }: Props) {
  const [decision, setDecision] = useState(status === "open" ? "reviewing" : "resolved")
  const suspend = decision === "suspend_user"
  const selectId = `${kind}-decision-${id}`

  return (
    <>
      <div>
        <label htmlFor={selectId} className="mb-2 block text-sm font-semibold text-text">
          გადაწყვეტილება
        </label>
        <select
          id={selectId}
          name="decision"
          value={decision}
          onChange={event => setDecision(event.target.value)}
          className="ui-input"
        >
          <option value="reviewing">გადაიყვანე განხილვაში</option>
          <option value="resolved">მონიშნე მოგვარებულად</option>
          <option value="dismissed">უარყავი რეპორტი</option>
          {kind === "listing" && <option value="hide_listing">დამალე განცხადება</option>}
          {kind === "story" && <option value="hide_story">დამალე სთორი</option>}
          <option value="suspend_user">{kind === "listing" ? "შეზღუდე გამყიდველი" : "შეზღუდე მომხმარებელი"}</option>
        </select>
        {suspend && (
          <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <input type="checkbox" name="confirmSuspension" value={id} required className="mt-0.5 size-5 shrink-0" />
            <span className="[overflow-wrap:anywhere]">
              ვადასტურებ ანგარიშის შეზღუდვას (<strong>{target}</strong>).
              აქტიური და დაჯავშნილი განცხადებები დაარქივდება.
              {kind === "story" && " ამ ანგარიშის ყველა სთორი წაიშლება."}
            </span>
          </label>
        )}
      </div>
      <ModerationSubmitButton
        idleLabel={suspend ? (kind === "listing" ? "გამყიდველის შეზღუდვა" : "ანგარიშის შეზღუდვა")
          : decision === "hide_listing" ? "განცხადების დამალვა"
          : decision === "hide_story" ? "სთორის დამალვა"
          : decision === "resolved" ? "მოგვარებულად მონიშვნა"
          : decision === "dismissed" ? "რეპორტის უარყოფა" : "შენახვა"}
        pendingLabel="ინახება…"
        className={suspend
          ? "min-h-12 self-end rounded-xl bg-red-700 px-5 py-3 font-bold text-white hover:bg-red-800"
          : "ui-btn-primary min-h-12 self-end px-6"}
      />
    </>
  )
}
