import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ handlers: {} as Record<string, (p: { new: unknown }) => void>, markRead: vi.fn(), adminMarkRead: vi.fn(), row: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ createClient: () => {
  const channel = { on: (_: string, c: { table: string }, fn: (p: { new: unknown }) => void) => { mocks.handlers[c.table] = fn; return channel }, subscribe: () => channel }
  const query = { select: () => query, eq: () => query, maybeSingle: mocks.row }
  return { channel: () => channel, removeChannel: vi.fn(), from: () => query }
} }))
vi.mock("@/app/dashboard/chats/actions", () => ({ markChatReadAction: mocks.markRead }))
vi.mock("@/app/admin/support/chats/actions", () => ({ markAdminSupportChatReadAction: mocks.adminMarkRead }))
import AdminSupportChatClient from "@/components/admin/AdminSupportChatClient"
import ChatThreadClient from "@/components/chat/ChatThreadClient"

const msg = (id: string, sender: string, at: string) => ({ id, chat_id: "c", sender_id: sender, body: `text ${id}`, created_at: at, message_type: "text" as const })
let visibility = "visible"
const show = async (value: string) => { visibility = value; await act(async () => { document.dispatchEvent(new Event("visibilitychange")) }) }
const mount = (messages = [msg("1", "me", "2026-12-20T10:00:00Z")], readAt: string | null = null) =>
  render(<ChatThreadClient chatId="c" currentUserId="me" initialMessages={messages} otherPartyLabel="ნინო" canSend initialHasMore={false} otherSide="seller" otherLastReadAt={readAt} />)

beforeEach(() => {
  vi.clearAllMocks()
  visibility = "visible"
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility as DocumentVisibilityState)
  Element.prototype.scrollTo = vi.fn() as never
  mocks.markRead.mockResolvedValue({ ok: true }); mocks.adminMarkRead.mockResolvedValue({ ok: true })
  mocks.row.mockResolvedValue({ data: null })
})
afterEach(() => { vi.restoreAllMocks() })

describe("seen status", () => {
  it("turns from sent to seen live, and never goes back", () => {
    mount()
    expect(screen.getByText(/გაგზავნილია/)).toBeInTheDocument()
    act(() => mocks.handlers.chats({ new: { seller_last_read_at: "2026-12-20T09:59:00Z" } }))
    expect(screen.queryByText(/ნანახია/)).toBeNull()
    act(() => mocks.handlers.chats({ new: { seller_last_read_at: "2026-12-20T10:00:05.123456+00:00" } }))
    expect(screen.getByText(/ნანახია/)).toBeInTheDocument()
    act(() => mocks.handlers.chats({ new: { seller_last_read_at: "2026-12-20T09:00:00Z" } }))
    expect(screen.getByText(/ნანახია/)).toBeInTheDocument()
  })
  it("ignores the viewer's own reading", () => {
    mount()
    act(() => mocks.handlers.chats({ new: { buyer_last_read_at: "2026-12-20T11:00:00Z", seller_last_read_at: null } }))
    expect(screen.queryByText(/ნანახია/)).toBeNull()
  })
  it("shows nothing when the other person wrote last", () => {
    mount([msg("1", "me", "2026-12-20T10:00:00Z"), msg("2", "other", "2026-12-20T10:01:00Z")], "2026-12-20T10:01:00Z")
    expect(screen.queryByText(/ნანახია|გაგზავნილია/)).toBeNull()
  })
})

describe("our own reading is reported honestly", () => {
  it("waits while the page is hidden and reports once on return", async () => {
    mount()
    await show("hidden")
    act(() => mocks.handlers.messages({ new: msg("2", "other", "2026-12-20T10:05:00Z") }))
    act(() => mocks.handlers.messages({ new: msg("3", "other", "2026-12-20T10:06:00Z") }))
    expect(mocks.markRead).not.toHaveBeenCalled()
    await show("visible")
    expect(mocks.markRead).toHaveBeenCalledOnce()
    await show("visible")
    expect(mocks.markRead).toHaveBeenCalledOnce()
  })
  it("marks at once when the chat is on screen", () => {
    mount()
    act(() => mocks.handlers.messages({ new: msg("2", "other", "2026-12-20T10:05:00Z") }))
    expect(mocks.markRead).toHaveBeenCalledOnce()
  })
  it("catches up on return if the live connection was lost", async () => {
    mount()
    mocks.row.mockResolvedValue({ data: { seller_last_read_at: "2026-12-20T10:10:00Z" } })
    await show("hidden"); await show("visible")
    expect(screen.getByText(/ნანახია/)).toBeInTheDocument()
  })
})

it("admin support shows when the customer has seen a reply from any admin", () => {
  render(<AdminSupportChatClient chatId="c" buyerId="b" buyerLastReadAt={null} initialHasMore={false} initialMessages={[msg("1", "admin-2", "2026-12-20T10:00:00Z")]} />)
  expect(screen.getByText(/გაგზავნილია/)).toBeInTheDocument()
  act(() => mocks.handlers.chats({ new: { buyer_last_read_at: "2026-12-20T10:02:00Z" } }))
  expect(screen.getByText(/ნანახია/)).toBeInTheDocument()
})
