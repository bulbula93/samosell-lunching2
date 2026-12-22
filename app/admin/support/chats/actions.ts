"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { requireAdminUser } from "@/lib/auth"
import { isChatUuid, validateChatMessageBody, CHAT_MESSAGE_PAGE_SIZE } from "@/lib/chats"
import {
  CHAT_IMAGE_BUCKET,
  CHAT_IMAGE_MAX_BYTES,
  chatImageErrorMessage,
  chatImageExtensionForMime,
  isChatImageMimeType,
  ownedChatImagePath,
  validateChatImageBlob,
} from "@/lib/chat-images"
import { createAdminClient } from "@/lib/supabase/admin"
import type { ChatMessage, ChatMessageCursor } from "@/types/chat"

type AdminSupportMessageRpcRow = {
  message_id: string
  message_body: string
  message_created_at: string
  recipient_id: string
}

export type AdminSupportSendResult =
  | { ok: true; message: ChatMessage }
  | { ok: false; message: string }

export type AdminSupportLoadResult =
  | { ok: true; messages: ChatMessage[]; hasMore: boolean }
  | { ok: false; message: string }

function supportErrorMessage(raw?: string | null) {
  const value = String(raw ?? "").toLowerCase()
  if (value.includes("not_authenticated")) return "სესია დასრულებულია. ხელახლა შედი ანგარიშში."
  if (value.includes("not_authorized")) return "Support Inbox-ზე წვდომა არ გაქვს."
  if (value.includes("conversation_not_found")) return "Support მიმოწერა ვერ მოიძებნა."
  if (value.includes("message_empty")) return "დაწერე შეტყობინება."
  if (value.includes("message_too_long")) return "შეტყობინება მაქსიმუმ 2000 სიმბოლო უნდა იყოს."
  if (value.includes("message_rate_limited")) return "ძალიან ბევრი შეტყობინება გაიგზავნა. ცოტა ხანში სცადე ხელახლა."
  return "შეტყობინების გაგზავნა ვერ მოხერხდა. სცადე ხელახლა."
}

function compactText(value: string, max = 180) {
  const normalized = value.replace(/\s+/g, " ").trim()
  return normalized.length <= max ? normalized : `${normalized.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

// Clears only the signed-in admin's own chat notifications for this thread.
// mark_chat_notifications_read enforces participation itself, so admins who
// are not the support account owner simply get a no-op.
async function clearOwnSupportChatNotifications(
  supabase: Awaited<ReturnType<typeof requireAdminUser>>["supabase"],
  chatId: string,
) {
  const { error } = await supabase.rpc("mark_chat_notifications_read", { p_chat_id: chatId })
  if (error) {
    console.error("[admin-support] mark chat notifications read failed", error.message)
  }
}

export async function sendAdminSupportMessageAction(input: {
  chatId: string
  body: string
  clientRequestId: string
}): Promise<AdminSupportSendResult> {
  if (!isChatUuid(input?.chatId) || !isChatUuid(input?.clientRequestId)) {
    return { ok: false, message: "მოთხოვნის მონაცემები არასწორია." }
  }

  const validation = validateChatMessageBody(input?.body)
  if (!validation.ok) return { ok: false, message: validation.message }

  const { supabase, user } = await requireAdminUser("/admin/support/chats")
  const { data, error } = await supabase
    .rpc("admin_send_support_message", {
      p_chat_id: input.chatId,
      p_body: validation.body,
      p_client_request_id: input.clientRequestId,
    })
    .single()

  const row = data as AdminSupportMessageRpcRow | null
  if (error || !row?.message_id || !row.recipient_id) {
    return { ok: false, message: supportErrorMessage(error?.message) }
  }

  return finishSupportReply(supabase, user.id, input.chatId, row, "text")
}

/** Notification, read state and page refresh shared by text and photo replies. */
async function finishSupportReply(
  supabase: Awaited<ReturnType<typeof requireAdminUser>>["supabase"],
  adminId: string,
  chatId: string,
  row: AdminSupportMessageRpcRow,
  messageType: "text" | "image",
): Promise<AdminSupportSendResult> {
  const { error: notificationError } = await createAdminClient()
    .from("notifications")
    .insert({
      user_id: row.recipient_id,
      type: "chat_message",
      title: "ახალი შეტყობინება",
      body: `SamoSell Help: ${compactText(row.message_body)}`,
      href: `/dashboard/chats/${chatId}`,
      actor_id: adminId,
      chat_id: chatId,
      event_key: `support_admin_message:${row.message_id}`,
      metadata: {
        message_id: row.message_id,
        official_support: true,
        admin_support_reply: true,
      },
    })

  if (notificationError && notificationError.code !== "23505") {
    console.error("[admin-support] user notification failed", notificationError.message)
  }

  // Replying means the admin has seen the thread.
  await clearOwnSupportChatNotifications(supabase, chatId)

  revalidatePath("/admin")
  revalidatePath("/admin/support/chats")
  revalidatePath(`/admin/support/chats/${chatId}`)
  revalidatePath("/dashboard/notifications")
  revalidatePath(`/dashboard/chats/${chatId}`)

  return {
    ok: true,
    message: {
      id: row.message_id,
      chat_id: chatId,
      sender_id: adminId,
      body: row.message_body,
      created_at: row.message_created_at,
      message_type: messageType,
    },
  }
}

/** RLS lets an admin read support chats only, so this also rejects ordinary user-to-user chats. */
async function isSupportChat(
  supabase: Awaited<ReturnType<typeof requireAdminUser>>["supabase"],
  chatId: string,
) {
  const { data, error } = await supabase.from("chats").select("id").eq("id", chatId).eq("chat_type", "support").maybeSingle()
  return !error && Boolean(data)
}

async function removeSupportImage(path: string) {
  try {
    const { error } = await createAdminClient().storage.from(CHAT_IMAGE_BUCKET).remove([path])
    if (error) console.error("[admin-support] image cleanup failed", error.message)
  } catch {
    console.error("[admin-support] image cleanup failed")
  }
}

export async function prepareAdminSupportImageAction(input: {
  chatId: string
  mimeType: string
  size: number
}): Promise<{ ok: true; path: string; token: string } | { ok: false; message: string }> {
  const { supabase, user } = await requireAdminUser("/admin/support/chats")
  const mimeType = String(input?.mimeType ?? "")
  const size = Number(input?.size ?? 0)
  if (!isChatUuid(input?.chatId) || !isChatImageMimeType(mimeType)) {
    return { ok: false, message: chatImageErrorMessage("chat_image_invalid_type") }
  }
  if (!Number.isSafeInteger(size) || size < 1 || size > CHAT_IMAGE_MAX_BYTES) {
    return { ok: false, message: chatImageErrorMessage("chat_image_invalid_size") }
  }
  if (!(await isSupportChat(supabase, input.chatId))) {
    return { ok: false, message: chatImageErrorMessage("conversation_not_found") }
  }
  const path = `${user.id}/${input.chatId}/${crypto.randomUUID()}.${chatImageExtensionForMime(mimeType)}`
  const { data, error } = await createAdminClient().storage.from(CHAT_IMAGE_BUCKET).createSignedUploadUrl(path, { upsert: false })
  if (error || !data?.token) return { ok: false, message: chatImageErrorMessage() }
  return { ok: true, path, token: data.token }
}

export async function abortAdminSupportImageAction(input: { chatId: string; path: string }) {
  const { user } = await requireAdminUser("/admin/support/chats")
  const path = String(input?.path ?? "")
  if (!isChatUuid(input?.chatId) || !ownedChatImagePath(path, user.id, input.chatId)) return { ok: false as const }
  // A photo that already belongs to a sent message must stay.
  const { data, error } = await createAdminClient().from("messages").select("id").eq("media_path", path).limit(1)
  if (error || data.length > 0) return { ok: false as const }
  await removeSupportImage(path)
  return { ok: true as const }
}

export async function sendAdminSupportImageAction(input: {
  chatId: string
  body?: string
  path: string
  mimeType: string
  size: number
  clientRequestId: string
}): Promise<AdminSupportSendResult> {
  const { supabase, user } = await requireAdminUser("/admin/support/chats")
  const path = String(input?.path ?? "")
  const mimeType = String(input?.mimeType ?? "")
  const size = Number(input?.size ?? 0)
  if (
    !isChatUuid(input?.chatId) ||
    !isChatUuid(input?.clientRequestId) ||
    !isChatImageMimeType(mimeType) ||
    !ownedChatImagePath(path, user.id, input.chatId)
  ) {
    return { ok: false, message: "ფოტოს მონაცემები არასწორია." }
  }

  const body = String(input?.body ?? "").trim()
  if (body) {
    const validation = validateChatMessageBody(body)
    if (!validation.ok) {
      await removeSupportImage(path)
      return { ok: false, message: validation.message }
    }
  }

  // The browser's type and size are claims: check the stored file itself before anyone can see it.
  try {
    const { data: blob, error } = await createAdminClient().storage.from(CHAT_IMAGE_BUCKET).download(path)
    if (error || !blob) throw new Error("chat_image_missing")
    await validateChatImageBlob(blob, mimeType, size)
  } catch (error) {
    await removeSupportImage(path)
    return { ok: false, message: chatImageErrorMessage(error instanceof Error ? error.message : "") }
  }

  const { data, error } = await supabase
    .rpc("admin_send_support_image", {
      p_chat_id: input.chatId,
      p_body: body,
      p_media_path: path,
      p_mime_type: mimeType,
      p_media_size: size,
      p_client_request_id: input.clientRequestId,
    })
    .single()
  const row = data as AdminSupportMessageRpcRow | null
  if (error || !row?.message_id || !row.recipient_id) {
    // Deletes the file only if no message uses it, in case the save succeeded but its answer was lost.
    await abortAdminSupportImageAction({ chatId: input.chatId, path })
    return { ok: false, message: error?.message ? chatImageErrorMessage(error.message) : supportErrorMessage() }
  }
  return finishSupportReply(supabase, user.id, input.chatId, row, "image")
}

export async function markAdminSupportChatReadAction(chatId: string) {
  if (!isChatUuid(chatId)) return { ok: false as const }
  const { supabase } = await requireAdminUser("/admin/support/chats")
  const { data, error } = await supabase.rpc("admin_mark_support_chat_read", {
    p_chat_id: chatId,
  })

  if (error || data !== true) return { ok: false as const }

  await clearOwnSupportChatNotifications(supabase, chatId)

  revalidatePath("/admin")
  revalidatePath("/admin/support/chats")
  revalidatePath(`/admin/support/chats/${chatId}`)
  return { ok: true as const }
}

export async function loadOlderAdminSupportMessagesAction(
  chatId: string,
  cursor: ChatMessageCursor,
): Promise<AdminSupportLoadResult> {
  const beforeDate = new Date(cursor?.createdAt ?? "")
  if (
    !isChatUuid(chatId) ||
    !isChatUuid(cursor?.id) ||
    Number.isNaN(beforeDate.getTime())
  ) {
    return { ok: false, message: "ძველი შეტყობინებების მოთხოვნა არასწორია." }
  }

  const { supabase } = await requireAdminUser("/admin/support/chats")
  const { data: supportChat, error: chatError } = await supabase
    .from("chats")
    .select("id")
    .eq("id", chatId)
    .eq("chat_type", "support")
    .maybeSingle()

  if (chatError || !supportChat) {
    return { ok: false, message: "Support მიმოწერა ვერ მოიძებნა." }
  }

  const before = beforeDate.toISOString()
  const { data, error } = await supabase
    .from("messages")
    .select("id, chat_id, sender_id, body, created_at, message_type, story_id")
    .eq("chat_id", chatId)
    .or(`created_at.lt.${before},and(created_at.eq.${before},id.lt.${cursor.id})`)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(CHAT_MESSAGE_PAGE_SIZE + 1)

  if (error) return { ok: false, message: "ძველი შეტყობინებები ვერ ჩაიტვირთა." }

  const rows = (data ?? []) as ChatMessage[]
  const hasMore = rows.length > CHAT_MESSAGE_PAGE_SIZE
  return {
    ok: true,
    messages: rows.slice(0, CHAT_MESSAGE_PAGE_SIZE).reverse(),
    hasMore,
  }
}

export type OpenSupportChatState = { message: string }

function openSupportChatErrorMessage(raw?: string | null) {
  const value = String(raw ?? "").toLowerCase()
  if (value.includes("not_authenticated")) return "სესია დასრულებულია. ხელახლა შედი ანგარიშში."
  if (value.includes("not_authorized")) return "Support Inbox-ზე წვდომა არ გაქვს."
  if (value.includes("support_user_invalid")) return "ამ მომხმარებელს SamoSell Help-ად ვერ მისწერ."
  if (value.includes("admin_open_support_chat")) return "ეს ფუნქცია ბაზაში ჯერ ჩართული არ არის."
  return "SamoSell Help ჩატი ვერ გაიხსნა. სცადე ხელახლა."
}

/**
 * Opens the user's official SamoSell Help thread, creating an empty one when
 * the account has none, and takes the admin to the support reply page.
 */
export async function openSupportChatForUserAction(
  _previous: OpenSupportChatState,
  formData: FormData,
): Promise<OpenSupportChatState> {
  const userId = formData.get("userId")
  if (!isChatUuid(userId)) return { message: "მომხმარებელი ვერ მოიძებნა." }

  const { supabase } = await requireAdminUser("/admin/support/chats")
  const { data, error } = await supabase.rpc("admin_open_support_chat", { p_user_id: userId })
  if (error || !isChatUuid(data)) {
    if (error) console.error("[admin-support] open support chat failed", error.message)
    return { message: openSupportChatErrorMessage(error?.message) }
  }

  revalidatePath("/admin/support/chats")
  redirect(`/admin/support/chats/${data}`)
}
