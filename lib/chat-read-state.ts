"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { SupabaseClient } from "@supabase/supabase-js"
import type { ChatMessage } from "@/types/chat"

export type ChatSide = "buyer" | "seller"

function later(current: string | null, next: unknown) {
  if (typeof next !== "string" || Number.isNaN(Date.parse(next))) return current
  return !current || Date.parse(next) > Date.parse(current) ? next : current
}

/**
 * Status under the newest message, only when it is the viewer's own: a reply already shows that it was seen.
 * The cursor is the other side's latest visit, not the moment of reading, so no time is shown.
 */
export function lastMessageStatus(messages: ChatMessage[], isOwn: (message: ChatMessage) => boolean, otherReadAt: string | null) {
  const last = messages.at(-1)
  if (!last || !isOwn(last)) return null
  return otherReadAt && Date.parse(otherReadAt) >= Date.parse(last.created_at) ? "seen" as const : "sent" as const
}

/**
 * Read state of an open conversation.
 * - otherReadAt follows the other side live; pass applyChatRow to the realtime "chats" UPDATE event.
 * - markReadWhenVisible reports our own reading only while the page is really on screen. A locked phone or a
 *   background tab waits until the person returns, so "seen" is never shown for an unseen message.
 */
export function useChatReadState({ supabase, chatId, otherSide, initialOtherReadAt, markRead }: {
  supabase: SupabaseClient
  chatId: string
  otherSide: ChatSide
  initialOtherReadAt: string | null
  markRead: () => Promise<unknown>
}) {
  const column = otherSide === "buyer" ? "buyer_last_read_at" : "seller_last_read_at"
  const [otherReadAt, setOtherReadAt] = useState(initialOtherReadAt)
  const pendingRef = useRef(false)

  const applyChatRow = useCallback((row: unknown) => {
    if (row && typeof row === "object") setOtherReadAt((current) => later(current, (row as Record<string, unknown>)[column]))
  }, [column])

  const markReadWhenVisible = useCallback(() => {
    if (document.visibilityState === "hidden") pendingRef.current = true
    else void markRead()
  }, [markRead])

  useEffect(() => {
    async function onVisible() {
      if (document.visibilityState !== "visible") return
      if (pendingRef.current) {
        pendingRef.current = false
        void markRead()
      }
      // Phones drop the live connection in the background, so read the current value once on return.
      const { data } = await supabase.from("chats").select(column).eq("id", chatId).maybeSingle()
      applyChatRow(data)
    }
    const handler = () => { void onVisible().catch(() => undefined) }
    document.addEventListener("visibilitychange", handler)
    return () => document.removeEventListener("visibilitychange", handler)
  }, [applyChatRow, chatId, column, markRead, supabase])

  return { otherReadAt, applyChatRow, markReadWhenVisible }
}
