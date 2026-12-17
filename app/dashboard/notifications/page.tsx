import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  openNotificationAction,
} from "@/app/dashboard/notifications/actions"
import Link from "next/link"
import PushPwaSettings from "@/components/pwa/PushPwaSettings"
import UiPageHeader from "@/components/shared/UiPageHeader"
import NotificationsTabs from "@/components/dashboard/NotificationsTabs"
import UiEmptyState from "@/components/shared/UiEmptyState"
import { requireAuthenticatedUser } from "@/lib/auth"

type NotificationRow = {
  id: string
  type: string
  title: string
  body: string | null
  href: string | null
  read_at: string | null
  created_at: string
}

function formatNotificationTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""

  return new Intl.DateTimeFormat("ka-GE", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

function notificationIcon(type: string) {
  if (type === "chat_started" || type === "chat_message") return "✉"
  if (type === "saved_search_match") return "⌕"
  if (
    type === "offer_created" ||
    type === "offer_accepted" ||
    type === "offer_rejected" ||
    type === "reservation_created" ||
    type === "reservation_released"
  ) return "₾"
  if (
    type === "review_request" ||
    type === "review_completed" ||
    type === "review_received" ||
    type === "review_request_canceled"
  ) return "★"
  if (type === "price_drop" || type === "favorite_offer") return "₾"
  if (type === "listing_favorited") return "♥"
  if (type === "followed_seller_listing") return "＋"
  if (type === "boost_expiry") return "VIP"
  return "•"
}

function readStatusLabel(type: string) {
  if (type === "review_completed") return "დასრულებულია"
  if (type === "review_request_canceled") return "გაუქმებულია"
  return "წაკითხულია"
}

const PAGE_SIZE = 40

export default async function DashboardNotificationsPage({
  searchParams,
}: {
  searchParams?: Promise<{ filter?: string | string[]; page?: string | string[] }>
}) {
  const { supabase } = await requireAuthenticatedUser("/dashboard/notifications")
  const params = (await searchParams) ?? {}
  const onlyUnread = params.filter === "unread"
  const requested = Number(Array.isArray(params.page) ? params.page[0] : params.page)
  const page = Number.isSafeInteger(requested * PAGE_SIZE) && Number.isInteger(requested) && requested > 0 ? requested : 1
  const offset = (page - 1) * PAGE_SIZE

  let listQuery = supabase
    .from("notifications")
    .select("id, type, title, body, href, read_at, created_at")
    .not("type", "in", "(chat_started,chat_message)")
  if (onlyUnread) listQuery = listQuery.is("read_at", null)
  const [{ data, error }, unreadResult] = await Promise.all([
    // One extra row tells us whether "show more" is needed.
    listQuery.order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + PAGE_SIZE),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .not("type", "in", "(chat_started,chat_message)")
      .is("read_at", null),
  ])

  if (error && error.code !== "PGRST103") throw new Error("Notifications could not be loaded.")

  const rows = (data ?? []) as NotificationRow[]
  const hasMore = rows.length > PAGE_SIZE
  const notifications = rows.slice(0, PAGE_SIZE)
  const unreadCount = unreadResult.count ?? notifications.filter((item) => !item.read_at).length
  const filterHref = (unread: boolean) => (unread ? "/dashboard/notifications?filter=unread" : "/dashboard/notifications")
  const pageHref = (n: number) => `/dashboard/notifications?${onlyUnread ? "filter=unread&" : ""}page=${n}`

  return (
    <main className="min-h-screen bg-bg px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
      <div className="mx-auto w-full max-w-4xl">
        <NotificationsTabs active="notifications" />
        <UiPageHeader
          eyebrow="განახლებები"
          title="შეტყობინებები"
          description="აქ გამოჩნდება შენახული ძებნების, შეთავაზებების, გაყიდვის, შეფასებებისა და სხვა მნიშვნელოვანი მოვლენების შეტყობინებები."
          actions={unreadCount > 0 ? (
            <form action={markAllNotificationsReadAction}>
              <button type="submit" className="ui-btn-secondary whitespace-nowrap">
                ყველა წაკითხულად
              </button>
            </form>
          ) : null}
        />

        <nav aria-label="შეტყობინებების ფილტრი" className="mt-6 flex gap-2 text-sm font-bold">
          <Link href={filterHref(false)} aria-current={!onlyUnread ? "page" : undefined}
            className={`inline-flex min-h-10 items-center rounded-full border px-4 ${!onlyUnread ? "border-brand bg-brand text-white" : "border-line bg-white text-text"}`}>ყველა</Link>
          <Link href={filterHref(true)} aria-current={onlyUnread ? "page" : undefined}
            className={`inline-flex min-h-10 items-center rounded-full border px-4 ${onlyUnread ? "border-brand bg-brand text-white" : "border-line bg-white text-text"}`}>წაუკითხავი ({unreadCount})</Link>
        </nav>

        <div className="mt-6"><PushPwaSettings /></div>

        {notifications.length === 0 ? (
          <div className="mt-6">
            <UiEmptyState
              icon="✓"
              title={page > 1 ? "ამ გვერდზე შეტყობინებები აღარ არის" : onlyUnread ? "ყველა შეტყობინება წაკითხულია" : "ჯერ შეტყობინებები არ გაქვს"}
              description="ახალი შეთავაზება, ფასის ცვლილება, შეფასება ან სხვა მნიშვნელოვანი განახლება აქ გამოჩნდება."
            />
          </div>
        ) : (
          <section className="mt-6 space-y-3" aria-label="შეტყობინებების სია">
            {notifications.map((notification) => {
              const unread = !notification.read_at
              return (
                <article
                  key={notification.id}
                  className={`ui-card flex gap-4 p-4 sm:p-5 ${unread ? "border-brand/35 bg-brand-soft/20" : ""}`}
                >
                  <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-black ${unread ? "bg-brand text-white" : "bg-surface-alt text-text-soft"}`}>
                    {notificationIcon(notification.type)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                      <h2 className="text-base font-black text-text">{notification.title}</h2>
                      <time className="shrink-0 text-xs font-semibold text-text-soft" dateTime={notification.created_at}>
                        {formatNotificationTime(notification.created_at)}
                      </time>
                    </div>
                    {notification.body ? (
                      <p className="mt-1 text-sm leading-6 text-text-soft">{notification.body}</p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {notification.href ? (
                        <form action={openNotificationAction}>
                          <input type="hidden" name="notificationId" value={notification.id} />
                          <input type="hidden" name="href" value={notification.href} />
                          <button type="submit" className="ui-btn-primary min-h-10 px-4 py-2 text-sm">
                            გახსნა
                          </button>
                        </form>
                      ) : null}
                      {unread ? (
                        <form action={markNotificationReadAction}>
                          <input type="hidden" name="notificationId" value={notification.id} />
                          <button type="submit" className="ui-btn-ghost min-h-10 px-3 py-2 text-sm">
                            წაკითხულად მონიშვნა
                          </button>
                        </form>
                      ) : (
                        <span className="text-xs font-bold text-text-soft">{readStatusLabel(notification.type)}</span>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </section>
        )}
        {page > 1 || hasMore ? (
          <nav aria-label="შეტყობინებების გვერდები" className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {page > 1 && <Link href={pageHref(page - 1)} className="ui-btn-secondary">← წინა</Link>}
            <span aria-current="page">{page}</span>
            {hasMore && <Link href={pageHref(page + 1)} className="ui-btn-secondary">შემდეგი →</Link>}
          </nav>
        ) : null}
      </div>
    </main>
  )
}
