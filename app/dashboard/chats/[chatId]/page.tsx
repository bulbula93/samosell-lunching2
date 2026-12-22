import { REVIEWS_ENABLED } from "@/lib/review-feature"
import { hydrateStoryContexts } from "@/lib/chat-story-context"
import Link from "next/link"
import { notFound } from "next/navigation"
import { updateChatVisibilityAction } from "@/app/dashboard/chats/actions"
import ChatCommercePanel, { type ChatOfferSummary } from "@/components/chat/ChatCommercePanel"
import ChatReviewCard from "@/components/chat/ChatReviewCard"
import ChatThreadClient from "@/components/chat/ChatThreadClient"
import OpenSupportChatButton from "@/components/admin/OpenSupportChatButton"
import SamoSellSupportAvatar from "@/components/chat/SamoSellSupportAvatar"
import BlockUserForm from "@/components/moderation/BlockUserForm"
import Avatar from "@/components/shared/Avatar"
import SmartImage from "@/components/shared/SmartImage"
import {
  CHAT_MESSAGE_PAGE_SIZE,
  canSendChatMessageForStatus,
  chatDisplayName,
  isChatUuid,
  isSupportChatForUser,
} from "@/lib/chats"
import { requireAuthenticatedUser } from "@/lib/auth"
import { formatPrice, listingStatusLabel } from "@/lib/listings"
import type { ChatMessage, ChatThread } from "@/types/chat"

export default async function ChatThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ chatId: string }>
  searchParams?: Promise<{ review?: string | string[] }>
}) {
  const { chatId } = await params
  const search = (await searchParams) ?? {}
  const reviewFeedback = Array.isArray(search.review) ? search.review[0] : search.review
  if (!isChatUuid(chatId)) notFound()

  const { supabase, user } = await requireAuthenticatedUser(`/dashboard/chats/${chatId}`)

  const { data: thread, error: threadError } = await supabase
    .from("chat_threads")
    .select(
      "id, chat_type, listing_id, buyer_id, seller_id, created_at, last_message_at, buyer_last_read_at, seller_last_read_at, listing_slug, listing_title, price, currency, listing_status, cover_image_url, counterparty_id, counterparty_username, counterparty_full_name, counterparty_city, last_message_body, last_message_sender_id, last_message_created_at, unread_count, sort_at, is_archived, counterparty_avatar_url",
    )
    .eq("id", chatId)
    .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`)
    .maybeSingle()

  if (threadError) throw new Error("CHAT_THREAD_QUERY_FAILED", { cause: threadError })
  if (!thread) notFound()

  const typedThread = thread as ChatThread

  // Opening a thread clears both its read cursor and its chat notifications,
  // even when the latest message is the viewer's own reply. Otherwise the
  // header badge can stay stuck on notifications that arrived before a reply.
  const [{ error: readError }, { error: notificationReadError }] = await Promise.all([
    supabase.rpc("mark_chat_read", { p_chat_id: chatId }),
    supabase.rpc("mark_chat_notifications_read", { p_chat_id: chatId }),
  ])
  if (readError) {
    console.error("Chat read state update failed.", { chatId })
  }
  if (notificationReadError) {
    console.error("Chat notification read state update failed.", { chatId })
  }

  const [messagesResult, listingStateResult, offersResult, blockResult, viewerProfileResult] = await Promise.all([
    supabase
      .from("messages")
      .select("id, chat_id, sender_id, body, created_at, message_type, story_id")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(CHAT_MESSAGE_PAGE_SIZE + 1),
    typedThread.listing_id
      ? supabase
          .from("listings")
          .select("status, reserved_for_user_id, sold_to_user_id")
          .eq("id", typedThread.listing_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    typedThread.chat_type === "listing"
      ? supabase
          .from("chat_offers")
          .select("id, amount, currency, status, created_at, responded_at, initiated_by")
          .eq("chat_id", chatId)
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("user_blocks")
      .select("blocked_id")
      .eq("blocker_id", user.id)
      .eq("blocked_id", typedThread.counterparty_id)
      .maybeSingle(),
    typedThread.chat_type === "support"
      ? Promise.resolve({ data: null, error: null })
      : supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle(),
  ])

  if (messagesResult.error) throw new Error("CHAT_MESSAGES_QUERY_FAILED", { cause: messagesResult.error })
  if (listingStateResult.error) throw new Error("CHAT_LISTING_STATE_QUERY_FAILED", { cause: listingStateResult.error })
  if (offersResult.error) throw new Error("CHAT_OFFERS_QUERY_FAILED", { cause: offersResult.error })

  const messageRows = (messagesResult.data ?? []) as ChatMessage[]
  await hydrateStoryContexts(supabase, messageRows)
  const hasOlderMessages = messageRows.length > CHAT_MESSAGE_PAGE_SIZE
  const typedMessages = messageRows.slice(0, CHAT_MESSAGE_PAGE_SIZE).reverse()
  const isSupportThread = typedThread.chat_type === "support"
  const isOfficialSupport = isSupportChatForUser(typedThread, user.id)
  const otherPartyLabel = chatDisplayName(typedThread, user.id)
  const listingStatus = listingStateResult.data?.status ?? typedThread.listing_status
  const canSend =
    typedThread.chat_type === "direct" ||
    typedThread.chat_type === "support" ||
    canSendChatMessageForStatus(listingStatus)
  const listingIsPublic = listingStatus === "active"
  const role = typedThread.buyer_id === user.id ? "buyer" : "seller"
  const isBlocked = isSupportThread ? false : Boolean(blockResult.data)
  // Admins writing from a personal chat appear under their own profile name.
  // Offer the official SamoSell Help thread instead.
  const showSupportSwitch = !isSupportThread && viewerProfileResult.data?.is_admin === true
  const mayReview = REVIEWS_ENABLED
    && typedThread.chat_type === "listing"
    && role === "buyer"
    && listingStatus === "sold"
    && listingStateResult.data?.sold_to_user_id === user.id
    && !isBlocked
    && Boolean(typedThread.listing_id && typedThread.listing_slug)

  const existingReviewResult = mayReview
    ? await supabase.from("listing_reviews")
      .select("score, comment")
      .eq("listing_id", typedThread.listing_id!)
      .eq("reviewer_id", user.id)
      .maybeSingle()
    : { data: null, error: null }
  if (existingReviewResult.error) {
    throw new Error("CHAT_BUYER_REVIEW_QUERY_FAILED", { cause: existingReviewResult.error })
  }

  const offers: ChatOfferSummary[] = (offersResult.data ?? []).map((offer) => ({
    id: offer.id,
    amount: Number(offer.amount),
    currency: offer.currency,
    status: offer.status as ChatOfferSummary["status"],
    created_at: offer.created_at,
    responded_at: offer.responded_at,
    initiated_by: offer.initiated_by === "seller" ? "seller" : "buyer",
  }))

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white">
      <header
        className="relative z-20 shrink-0 border-b border-line bg-white px-3 pb-3 sm:px-4 sm:py-3"
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
      >
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/chats"
            aria-label="მიმოწერების სიაში დაბრუნება"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-text transition hover:bg-surface-alt lg:hidden"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="2">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>

          {isOfficialSupport ? (
            <SamoSellSupportAvatar sizeClassName="h-11 w-11" />
          ) : (
            <Avatar
              src={typedThread.counterparty_avatar_url}
              alt={otherPartyLabel}
              fallbackText={otherPartyLabel}
              sizeClassName="h-11 w-11"
              textClassName="text-sm"
            />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-base font-black text-text sm:text-lg">
                {otherPartyLabel}
              </h1>
              {isOfficialSupport ? (
                <span className="shrink-0 rounded-full bg-brand-soft px-2 py-1 text-[10px] font-black text-brand">
                  ✓ ოფიციალური
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-xs text-text-soft">
              {isOfficialSupport
                ? "SamoSell-ის ოფიციალური მხარდაჭერა"
                : isSupportThread
                  ? "Support მოთხოვნა"
                  : typedThread.chat_type === "direct"
                    ? "პირადი დიალოგი"
                    : role === "buyer"
                      ? "გამყიდველი"
                      : "მყიდველი"}
              {!isSupportThread && typedThread.counterparty_city ? ` · ${typedThread.counterparty_city}` : ""}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!isOfficialSupport && typedThread.counterparty_username ? (
              <Link
                href={`/seller/${encodeURIComponent(typedThread.counterparty_username)}`}
                className="hidden rounded-full border border-line px-3 py-2 text-xs font-bold text-text transition hover:bg-surface-alt sm:inline-flex"
              >
                პროფილის ნახვა
              </Link>
            ) : null}

            <form action={updateChatVisibilityAction} className="hidden sm:block">
              <input type="hidden" name="chatId" value={typedThread.id} />
              <input
                type="hidden"
                name="intent"
                value={typedThread.is_archived ? "restore" : "archive"}
              />
              <input type="hidden" name="returnTo" value="thread" />
              <button
                type="submit"
                className="rounded-full border border-line px-3 py-2 text-xs font-bold text-text transition hover:bg-surface-alt"
              >
                {typedThread.is_archived ? "აღდგენა" : "არქივი"}
              </button>
            </form>

            {!isOfficialSupport && !blockResult.error ? (
              <div className="hidden sm:block">
                <BlockUserForm
                  blockedId={typedThread.counterparty_id}
                  nextPath={`/dashboard/chats/${typedThread.id}`}
                  isBlocked={isBlocked}
                />
              </div>
            ) : null}

            <details className="group relative sm:hidden">
              <summary
                aria-label="მიმოწერის მოქმედებები"
                className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full text-xl font-black text-text transition hover:bg-surface-alt [&::-webkit-details-marker]:hidden"
              >
                <span aria-hidden="true">⋯</span>
              </summary>
              <div className="absolute right-0 top-[calc(100%+8px)] z-40 w-60 rounded-2xl border border-line bg-white p-2 shadow-[0_18px_50px_rgba(7,63,59,0.18)]">
                {!isOfficialSupport && typedThread.counterparty_username ? (
                  <Link
                    href={`/seller/${encodeURIComponent(typedThread.counterparty_username)}`}
                    className="block rounded-xl px-3 py-3 text-sm font-bold text-text transition hover:bg-surface-alt"
                  >
                    პროფილის ნახვა
                  </Link>
                ) : null}

                <form action={updateChatVisibilityAction}>
                  <input type="hidden" name="chatId" value={typedThread.id} />
                  <input
                    type="hidden"
                    name="intent"
                    value={typedThread.is_archived ? "restore" : "archive"}
                  />
                  <input type="hidden" name="returnTo" value="thread" />
                  <button
                    type="submit"
                    className="block w-full rounded-xl px-3 py-3 text-left text-sm font-bold text-text transition hover:bg-surface-alt"
                  >
                    {typedThread.is_archived ? "არქივიდან აღდგენა" : "არქივში გადატანა"}
                  </button>
                </form>

                {!isOfficialSupport && !blockResult.error ? (
                  <div className="mt-1 border-t border-line pt-2">
                    <BlockUserForm
                      blockedId={typedThread.counterparty_id}
                      nextPath={`/dashboard/chats/${typedThread.id}`}
                      isBlocked={isBlocked}
                    />
                  </div>
                ) : null}
              </div>
            </details>
          </div>
        </div>

        {showSupportSwitch ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5">
            <p className="min-w-0 flex-1 text-xs font-semibold text-amber-900">
              ეს პირადი ჩატია: აქ დაწერილი მესიჯი შენი პროფილის სახელით მიდის.
            </p>
            <OpenSupportChatButton
              userId={typedThread.counterparty_id}
              className="rounded-full bg-brand px-3 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
            />
          </div>
        ) : null}

        {typedThread.chat_type === "listing" ? (
          <div className="mt-3 flex items-center gap-3 rounded-xl bg-surface-alt px-3 py-2.5">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-white">
              <SmartImage
                src={typedThread.cover_image_url}
                alt={typedThread.listing_title || "განცხადება"}
                wrapperClassName="h-full w-full"
                fallbackLabel="სურათი არ არის"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-black text-text">
                {typedThread.listing_title || "განცხადება"}
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-text-soft">
                {typedThread.price !== null && typedThread.currency ? (
                  <span className="font-bold text-text">
                    {formatPrice(typedThread.price, typedThread.currency)}
                  </span>
                ) : null}
                {listingStatus ? <span>· {listingStatusLabel(listingStatus)}</span> : null}
              </div>
            </div>
            {listingIsPublic && typedThread.listing_slug ? (
              <Link
                href={`/listing/${typedThread.listing_slug}`}
                className="shrink-0 rounded-full bg-white px-3 py-2 text-xs font-bold text-text ring-1 ring-inset ring-line transition hover:ring-brand/30"
              >
                ნივთი
              </Link>
            ) : null}
          </div>
        ) : null}

        {typedThread.chat_type === "listing" &&
        listingStatus &&
        typedThread.price !== null &&
        typedThread.currency ? (
          <ChatCommercePanel
            chatId={typedThread.id}
            role={role}
            buyerId={typedThread.buyer_id}
            currentUserId={user.id}
            listingStatus={listingStatus}
            listingPrice={Number(typedThread.price)}
            currency={typedThread.currency}
            reservedForUserId={listingStateResult.data?.reserved_for_user_id ?? null}
            soldToUserId={listingStateResult.data?.sold_to_user_id ?? null}
            initialOffers={offers}
          />
        ) : null}
      </header>

      <div className="min-h-0 flex-1">
        <ChatThreadClient
          key={typedThread.id}
          chatId={typedThread.id}
          currentUserId={user.id}
          initialMessages={typedMessages}
          otherPartyLabel={otherPartyLabel}
          canSend={canSend && !isBlocked}
          initialHasMore={hasOlderMessages}
          isOfficialSupport={isOfficialSupport}
          otherSide={role === "buyer" ? "seller" : "buyer"}
          otherLastReadAt={(role === "buyer" ? typedThread.seller_last_read_at : typedThread.buyer_last_read_at) ?? null}
          reviewPrompt={mayReview && typedThread.listing_id && typedThread.listing_slug ? (
            <ChatReviewCard
              chatId={typedThread.id}
              listingId={typedThread.listing_id}
              listingSlug={typedThread.listing_slug}
              existingReview={existingReviewResult.data}
              feedbackCode={reviewFeedback}
            />
          ) : null}
        />
      </div>
    </div>
  )
}
