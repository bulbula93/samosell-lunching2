import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const root = process.cwd()
const read = (path: string) => readFileSync(join(root, path), "utf8")

const threadPage = read("app/dashboard/chats/[chatId]/page.tsx")
const adminActions = read("app/admin/support/chats/actions.ts")
const adminClient = read("components/admin/AdminSupportChatClient.tsx")

describe("chat unread badge is cleared when a thread is seen", () => {
  it("clears chat notifications on the server when a user opens a thread", () => {
    expect(threadPage).toContain('rpc("mark_chat_read"')
    expect(threadPage).toContain('rpc("mark_chat_notifications_read"')
  })

  it("clears the admin's own chat notifications on open and on reply", () => {
    expect(adminActions).toContain('rpc("mark_chat_notifications_read"')
    const markAction = adminActions.slice(adminActions.indexOf("export async function markAdminSupportChatReadAction"))
    expect(markAction).toContain("clearOwnSupportChatNotifications(supabase, chatId)")
    const sendAction = adminActions.slice(
      adminActions.indexOf("export async function sendAdminSupportMessageAction"),
      adminActions.indexOf("export async function markAdminSupportChatReadAction"),
    )
    expect(sendAction).toContain("clearOwnSupportChatNotifications(supabase, input.chatId)")
  })

  it("does not skip mark-read when the last support message is the admin's own reply", () => {
    expect(adminClient).not.toContain("if (last?.sender_id === buyerId) void markRead()")
  })

  it("marks an admin support thread read once per chat, not on every revalidation", () => {
    expect(adminClient).toContain("markedOnOpenRef.current === chatId")
    const openEffect = adminClient.slice(adminClient.indexOf("const markedOnOpenRef"))
    expect(openEffect.slice(0, openEffect.indexOf("}, [chatId, markRead])"))).not.toContain("initialMessages")
  })

  it("never clears notifications with the service-role client", () => {
    const helper = adminActions.slice(
      adminActions.indexOf("async function clearOwnSupportChatNotifications"),
      adminActions.indexOf("export async function sendAdminSupportMessageAction"),
    )
    expect(helper).not.toContain("createAdminClient")
  })
})
