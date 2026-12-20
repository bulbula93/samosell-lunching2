import { readFileSync } from "node:fs"
import { act, fireEvent, render } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"

vi.mock("@/lib/supabase/client", () => ({ createClient: () => { const c = { on: () => c, subscribe: () => c }; return { channel: () => c, removeChannel: vi.fn() } } }))
vi.mock("@/app/dashboard/chats/actions", () => ({ markChatReadAction: vi.fn(async () => ({ ok: true })) }))
import ChatThreadClient from "@/components/chat/ChatThreadClient"

afterEach(() => { vi.unstubAllGlobals() })

it("keeps fields at 16px on iOS only, without disabling pinch zoom", () => {
  const css = readFileSync("app/globals.css", "utf8")
  expect(css).toMatch(/@supports \(-webkit-touch-callout: none\) \{[^}]*textarea,\s*select \{\s*font-size: 16px;/)
  expect(readFileSync("app/layout.tsx", "utf8")).not.toMatch(/maximumScale|userScalable/)
})

it("follows the newest message when the keyboard shrinks the list, but not while reading older ones", () => {
  let resized = () => {}
  vi.stubGlobal("ResizeObserver", class { constructor(fn: () => void) { resized = fn } observe() {} disconnect() {} })
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { fn(0); return 1 })
  const { container } = render(<ChatThreadClient chatId="c" currentUserId="me" otherSide="seller" otherLastReadAt={null} otherPartyLabel="ნინო" canSend initialHasMore={false}
    initialMessages={[{ id: "1", chat_id: "c", sender_id: "other", body: "გამარჯობა", created_at: "2026-12-20T10:00:00Z", message_type: "text" }]} />)
  const list = container.querySelector(".overflow-y-auto") as HTMLElement
  let height = 600
  Object.defineProperty(list, "scrollHeight", { value: 1000 })
  Object.defineProperty(list, "clientHeight", { get: () => height })
  list.scrollTop = 400
  fireEvent.scroll(list)
  height = 250
  act(() => resized())
  expect(list.scrollTop).toBe(1000)
  list.scrollTop = 200
  fireEvent.scroll(list)
  act(() => resized())
  expect(list.scrollTop).toBe(200)
})
