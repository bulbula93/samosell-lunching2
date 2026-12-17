"use server"

import { revalidatePath } from "next/cache"
import { recordBuyerContact } from "@/lib/growth/server"
import { isValidListingSlug } from "@/lib/listing-page"
import { normalizeOfferAmount, offerMessage } from "@/lib/offers"
import { notifyChatMessage } from "@/lib/notifications"
import { invalidatePublicMarketplace } from "@/lib/public-marketplace-invalidation"
import { chatErrorMessage, isChatUuid } from "@/lib/chats"
import { enforceRateLimit } from "@/lib/rate-limit"
import { createClient } from "@/lib/supabase/server"

export type ChatCommerceResult =
  // openChatId: the client navigates to this chat after a successful action.
  | { ok: true; message: string; openChatId?: string }
  | { ok: false; message: string }

function commerceErrorMessage(value?: string | null) {
  const message = String(value ?? "").toLowerCase()
  if (message.includes("not_authenticated")) return "სესია დასრულდა. თავიდან შედი ანგარიშში."
  if (message.includes("account_suspended")) return "ამ ანგარიშზე სავაჭრო მოქმედებები დროებით შეზღუდულია."
  if (message.includes("conversation_blocked")) return "ამ მომხმარებელთან სავაჭრო მოქმედებები დაბლოკილია."
  if (message.includes("invalid_offer_amount")) return "შეთავაზებული ფასი უნდა იყოს 0-ზე მეტი და არ უნდა აღემატებოდეს განცხადების ფასს."
  if (message.includes("invalid_discount_amount")) return "ფასდაკლება უნდა იყოს 0-ზე მეტი და განცხადების ფასზე ნაკლები."
  if (message.includes("offer_expired")) return "ამ შეთავაზებას ვადა გაუვიდა. მისწერე გამყიდველს."
  if (message.includes("offer_rate_limited")) return "ახალი შეთავაზების გაგზავნამდე ცოტა ხანი დაელოდე."
  if (message.includes("buyer_message_required")) return "ფასის შეთავაზებამდე ჯერ მისწერე გამყიდველს ჩათში."
  if (message.includes("offer_already_resolved")) return "ეს შეთავაზება უკვე დამუშავებულია. განაახლე გვერდი."
  if (message.includes("offer_not_found")) return "შეთავაზება ვერ მოიძებნა ან მისი მართვის უფლება არ გაქვს."
  if (message.includes("reservation_not_found")) return "ამ მყიდველისთვის აქტიური ჯავშანი ვერ მოიძებნა."
  if (message.includes("reserved_for_other_buyer")) return "ნივთი სხვა მყიდველისთვისაა დაჯავშნილი."
  if (message.includes("listing_unavailable")) return "განცხადება ამ მოქმედებისთვის აღარ არის ხელმისაწვდომი."
  if (message.includes("invalid_reservation_buyer")) return "ამ მომხმარებლისთვის ნივთის დაჯავშნა ვერ მოხერხდა."
  if (message.includes("offer_not_allowed") || message.includes("reservation_not_allowed") || message.includes("sale_not_allowed")) {
    return "ამ ჩათში ამ მოქმედების შესრულების უფლება არ გაქვს."
  }
  return "მოქმედება ვერ შესრულდა. მონაცემები არ შეცვლილა — სცადე ხელახლა."
}

async function rateLimitedClient() {
  const supabase = await createClient()
  try {
    await enforceRateLimit(supabase, "chat_commerce")
  } catch (error) {
    return {
      supabase,
      error: error instanceof Error ? error.message : "ძალიან ბევრი მოთხოვნა გაიგზავნა. ცოტა ხანში სცადე ხელახლა.",
    }
  }
  return { supabase, error: "" }
}

function revalidateChat(chatId: string) {
  revalidatePath(`/dashboard/chats/${chatId}`)
  revalidatePath("/dashboard/chats")
  revalidatePath("/dashboard/listings")
  invalidatePublicMarketplace()
  revalidatePath("/catalog")
}

export async function createChatOfferAction(input: {
  chatId: string
  amount: number
}): Promise<ChatCommerceResult> {
  const chatId = String(input?.chatId ?? "")
  const amount = Number(input?.amount)
  if (!isChatUuid(chatId) || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, message: "შეთავაზების მონაცემები არასწორია." }
  }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }

  const { error } = await supabase.rpc("create_chat_offer", {
    p_chat_id: chatId,
    p_amount: amount,
  })
  if (error) return { ok: false, message: commerceErrorMessage(error.message) }

  revalidateChat(chatId)
  return { ok: true, message: "ფასის შეთავაზება გაიგზავნა." }
}

export async function respondChatOfferAction(input: {
  chatId: string
  offerId: string
  action: "accept" | "reject"
}): Promise<ChatCommerceResult> {
  const chatId = String(input?.chatId ?? "")
  const offerId = String(input?.offerId ?? "")
  const action = input?.action
  if (!isChatUuid(chatId) || !isChatUuid(offerId) || (action !== "accept" && action !== "reject")) {
    return { ok: false, message: "შეთავაზების მოქმედება არასწორია." }
  }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }

  const { error } = await supabase.rpc("respond_chat_offer", {
    p_offer_id: offerId,
    p_action: action,
  })
  if (error) return { ok: false, message: commerceErrorMessage(error.message) }

  revalidateChat(chatId)
  return {
    ok: true,
    message: action === "accept" ? "შეთავაზება მიიღე და ნივთი ამ მყიდველისთვის დაიჯავშნა." : "შეთავაზება უარყავი.",
  }
}

export async function reserveChatListingAction(chatIdInput: string): Promise<ChatCommerceResult> {
  const chatId = String(chatIdInput ?? "")
  if (!isChatUuid(chatId)) return { ok: false, message: "ჩათის იდენტიფიკატორი არასწორია." }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }

  const { error } = await supabase.rpc("reserve_chat_listing", { p_chat_id: chatId })
  if (error) return { ok: false, message: commerceErrorMessage(error.message) }

  revalidateChat(chatId)
  return { ok: true, message: "ნივთი ამ მყიდველისთვის დაიჯავშნა." }
}

export async function releaseChatReservationAction(chatIdInput: string): Promise<ChatCommerceResult> {
  const chatId = String(chatIdInput ?? "")
  if (!isChatUuid(chatId)) return { ok: false, message: "ჩათის იდენტიფიკატორი არასწორია." }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }

  const { error } = await supabase.rpc("release_chat_reservation", { p_chat_id: chatId })
  if (error) return { ok: false, message: commerceErrorMessage(error.message) }

  revalidateChat(chatId)
  return { ok: true, message: "ჯავშანი მოიხსნა და განცხადება ისევ აქტიურია." }
}

export async function completeChatSaleAction(chatIdInput: string): Promise<ChatCommerceResult> {
  const chatId = String(chatIdInput ?? "")
  if (!isChatUuid(chatId)) return { ok: false, message: "ჩათის იდენტიფიკატორი არასწორია." }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }

  const { data, error } = await supabase.rpc("complete_chat_sale", { p_chat_id: chatId })
  if (error) return { ok: false, message: commerceErrorMessage(error.message) }

  const payload = data as { listing_slug?: string } | null
  revalidateChat(chatId)
  if (payload?.listing_slug) revalidatePath(`/listing/${payload.listing_slug}`)
  return { ok: true, message: "ნივთი ამ მყიდველზე გაყიდულად მოინიშნა. შეფასების მოთხოვნაც გაიგზავნა." }
}

/** A price offer straight from the listing page: opens the chat, writes the message and records the offer. */
export async function makeListingOfferAction(input: {
  listingId: string
  listingSlug: string
  amount: number
  clientRequestId: string
}): Promise<ChatCommerceResult> {
  const { listingId, clientRequestId } = input ?? {}
  const listingSlug = String(input?.listingSlug ?? "")
  const amount = normalizeOfferAmount(input?.amount)
  if (!isChatUuid(listingId) || !isChatUuid(clientRequestId) || !isValidListingSlug(listingSlug) || amount === null) {
    return { ok: false, message: "შეთავაზების მონაცემები არასწორია." }
  }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, message: commerceErrorMessage("not_authenticated") }

  // Check the amount before the message goes out, so a bad amount leaves nothing behind.
  const { data: listing, error: listingError } = await supabase
    .from("listings")
    .select("price, status, sale_type")
    .eq("id", listingId)
    .maybeSingle()
  if (listingError) return { ok: false, message: commerceErrorMessage() }
  if (!listing || listing.status !== "active" || listing.sale_type === "gift") {
    return { ok: false, message: commerceErrorMessage("listing_unavailable") }
  }
  if (amount > Number(listing.price)) return { ok: false, message: commerceErrorMessage("invalid_offer_amount") }

  const { data: existingChat } = await supabase
    .from("chats").select("id").eq("listing_id", listingId).eq("buyer_id", user.id).maybeSingle()

  const { data, error } = await supabase.rpc("start_chat_with_message", {
    p_listing_id: listingId,
    p_body: offerMessage(amount),
    p_client_request_id: clientRequestId,
  }).single()
  const row = data as { chat_id: string; message_id: string; message_body: string } | null
  if (error || !row?.chat_id) return { ok: false, message: chatErrorMessage(error?.message) }

  const { error: offerError } = await supabase.rpc("create_chat_offer", { p_chat_id: row.chat_id, p_amount: amount })

  // The seller hears about the offer itself; the chat alert (with its one-time e-mail) is
  // only needed for a new conversation or when the offer could not be recorded.
  if (!existingChat || offerError) {
    await notifyChatMessage({
      chatId: row.chat_id,
      messageId: row.message_id,
      senderId: user.id,
      body: row.message_body,
      firstMessage: !existingChat,
    }).catch(() => undefined)
  }
  if (!existingChat) await recordBuyerContact(user.id, row.chat_id, listingId).catch(() => undefined)

  revalidatePath("/dashboard/chats")
  revalidatePath(`/dashboard/chats/${row.chat_id}`)
  return {
    ok: true,
    message: offerError ? "შეტყობინება გაიგზავნა." : "ფასის შეთავაზება გაიგზავნა.",
    openChatId: row.chat_id,
  }
}

/** The seller's counter-offer inside a chat the buyer started. */
export async function createSellerChatOfferAction(input: { chatId: string; amount: number }): Promise<ChatCommerceResult> {
  const chatId = String(input?.chatId ?? "")
  const amount = normalizeOfferAmount(input?.amount)
  if (!isChatUuid(chatId) || amount === null) return { ok: false, message: "შეთავაზების მონაცემები არასწორია." }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }

  const { error } = await supabase.rpc("create_seller_chat_offer", { p_chat_id: chatId, p_amount: amount })
  if (error) return { ok: false, message: commerceErrorMessage(error.message) }

  revalidateChat(chatId)
  return { ok: true, message: "შეთავაზება მყიდველს გაეგზავნა." }
}

/** One discount per listing for everyone who favourited it. The seller only ever learns a count. */
export async function sendFavoriteOffersAction(input: { listingId: string; amount: number }): Promise<ChatCommerceResult> {
  const listingId = String(input?.listingId ?? "")
  const amount = normalizeOfferAmount(input?.amount)
  if (!isChatUuid(listingId) || amount === null) return { ok: false, message: "ფასდაკლების მონაცემები არასწორია." }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }

  const { data, error } = await supabase.rpc("send_favorite_offers", { p_listing_id: listingId, p_amount: amount })
  if (error) return { ok: false, message: commerceErrorMessage(error.message) }

  revalidatePath("/dashboard/listings")
  const sent = Number(data ?? 0)
  return sent > 0
    ? { ok: true, message: `შეთავაზება გაეგზავნა ${sent} ადამიანს.` }
    : { ok: false, message: "ახალი დაინტერესებული მყიდველი ჯერ არ არის." }
}

export async function respondFavoriteOfferAction(input: {
  offerId: string
  listingSlug: string
  action: "accept" | "decline"
}): Promise<ChatCommerceResult> {
  const offerId = String(input?.offerId ?? "")
  const listingSlug = String(input?.listingSlug ?? "")
  const action = input?.action
  if (!isChatUuid(offerId) || !isValidListingSlug(listingSlug) || (action !== "accept" && action !== "decline")) {
    return { ok: false, message: "შეთავაზების მოქმედება არასწორია." }
  }

  const { supabase, error: rateError } = await rateLimitedClient()
  if (rateError) return { ok: false, message: rateError }

  const { data, error } = await supabase.rpc("respond_favorite_offer", { p_offer_id: offerId, p_action: action })
  if (error) return { ok: false, message: commerceErrorMessage(error.message) }

  revalidatePath(`/listing/${listingSlug}`)
  if (action === "decline" || typeof data !== "string") return { ok: true, message: "შეთავაზება უარყავი." }
  revalidateChat(data)
  return { ok: true, message: "შეთავაზება მიიღე. ნივთი შენთვის დაიჯავშნა.", openChatId: data }
}
