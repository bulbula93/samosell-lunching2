"use client"

import { useActionState } from "react"
import { openSupportChatForUserAction } from "@/app/admin/support/chats/actions"

type OpenSupportChatButtonProps = {
  userId: string
  className?: string
}

/** Admin-only: opens (or creates) the user's official SamoSell Help thread. */
export default function OpenSupportChatButton({ userId, className }: OpenSupportChatButtonProps) {
  const [state, action, pending] = useActionState(openSupportChatForUserAction, { message: "" })
  return (
    <form action={action}>
      <input type="hidden" name="userId" value={userId} />
      <button
        type="submit"
        disabled={pending}
        className={className ?? "ui-btn-primary w-full text-center disabled:opacity-50"}
      >
        {pending ? "იხსნება…" : "მიწერე SamoSell Help-ად"}
      </button>
      {state.message ? <p role="alert" className="mt-2 text-xs text-red-700">{state.message}</p> : null}
    </form>
  )
}
