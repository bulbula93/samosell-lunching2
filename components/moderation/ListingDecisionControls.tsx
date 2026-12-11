"use client"

import { useState } from "react"
import ModerationSubmitButton from "@/components/moderation/ModerationSubmitButton"

const DECISIONS = [
  { value: "reviewing", label: "გადაიყვანე განხილვაში", submit: "შენახვა" },
  { value: "resolved", label: "მონიშნე მოგვარებულად", submit: "მოგვარებულად მონიშვნა" },
  { value: "dismissed", label: "უარყავი რეპორტი", submit: "რეპორტის უარყოფა" },
  { value: "hide_listing", label: "დამალე განცხადება", submit: "განცხადების დამალვა" },
  { value: "suspend_user", label: "შეზღუდე გამყიდველი", submit: "გამყიდველის შეზღუდვა" },
] as const

/** Decision picker whose button names the action and which warns before restricting a seller. */
export default function ListingDecisionControls({ id, defaultValue, sellerLabel }: {
  id: string
  defaultValue: string
  sellerLabel: string
}) {
  const [decision, setDecision] = useState(defaultValue)
  const current = DECISIONS.find((item) => item.value === decision) ?? DECISIONS[0]

  return (
    <>
      <div>
        <label htmlFor={`listing-decision-${id}`} className="mb-2 block text-sm font-semibold text-text">გადაწყვეტილება</label>
        <select id={`listing-decision-${id}`} name="decision" value={decision} onChange={(event) => setDecision(event.target.value)} className="ui-input">
          {DECISIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        {decision === "suspend_user" ? (
          <p role="alert" className="mt-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold leading-6 text-red-800">
            შეიზღუდება გამყიდველი: {sellerLabel}. მისი აქტიური განცხადებები დაარქივდება.
          </p>
        ) : null}
      </div>
      <ModerationSubmitButton
        idleLabel={current.submit}
        pendingLabel="ინახება…"
        className={`ui-btn-primary min-h-12 self-end px-6`}
      />
    </>
  )
}
