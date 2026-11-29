import Link from "next/link"
import StatCard from "@/components/shared/StatCard"
import { requireAdminUser } from "@/lib/auth"

type SupportThread = {
  id: string
  buyer_id: string
  sort_at: string
  counterparty_username: string | null
  counterparty_full_name: string | null
  counterparty_city: string | null
  counterparty_avatar_url: string | null
  last_message_body: string | null
  last_message_sender_id: string | null
  last_message_created_at: string | null
  customer_has_written: boolean
  unread_count: number
}

type InboxView = "conversations" | "unread" | "waiting" | "greetings" | "all"

type InboxResult = {
  view: InboxView
  page: number
  page_size: number
  total: number
  counts: {
    conversations: number
    unread: number
    waiting: number
    greetings: number
    total: number
  }
  threads: SupportThread[]
}

const INBOX_VIEWS: { value: InboxView; label: string }[] = [
  { value: "conversations", label: "მომხმარებლის საუბრები" },
  { value: "unread", label: "მხოლოდ წაუკითხავი" },
  { value: "waiting", label: "პასუხს ელოდება" },
  { value: "greetings", label: "ავტომატური მისალმებები" },
  { value: "all", label: "ყველა" },
]

const PAGE_SIZE = 30

function parseView(value: string): InboxView {
  return INBOX_VIEWS.some((view) => view.value === value)
    ? (value as InboxView)
    : "conversations"
}

function inboxHref(params: { q: string; state: InboxView; page: number }) {
  const search = new URLSearchParams()
  if (params.q) search.set("q", params.q)
  if (params.state !== "conversations") search.set("state", params.state)
  if (params.page > 1) search.set("page", String(params.page))
  const query = search.toString()
  return query ? `/admin/support/chats?${query}` : "/admin/support/chats"
}

function formatDate(value?: string | null) {
  if (!value) return "—"
  return new Intl.DateTimeFormat("ka-GE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tbilisi",
  }).format(new Date(value))
}

function compactText(value?: string | null, max = 150) {
  const normalized = String(value ?? "").replace(/\s+/g, " ").trim()
  if (!normalized) return "მიმოწერა ჯერ არ დაწყებულა."
  return normalized.length <= max
    ? normalized
    : `${normalized.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

export default async function AdminSupportChatsPage({
  searchParams,
}: {
  searchParams?: Promise<{
    q?: string | string[]
    state?: string | string[]
    page?: string | string[]
  }>
}) {
  const params = (await searchParams) ?? {}
  const q = (typeof params.q === "string" ? params.q : "").trim().slice(0, 120)
  const state = parseView(typeof params.state === "string" ? params.state : "")
  const requestedPage = Number.parseInt(typeof params.page === "string" ? params.page : "1", 10)
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 10000) : 1

  const { supabase } = await requireAdminUser("/dashboard")

  // Filtering, search and pagination run in the database; only one page of
  // threads reaches the server.
  const { data, error } = await supabase.rpc("admin_support_inbox", {
    p_view: state,
    p_query: q || null,
    p_page: page,
    p_page_size: PAGE_SIZE,
  })

  const inbox = (data ?? null) as InboxResult | null
  const threads = inbox?.threads ?? []
  const counts = inbox?.counts ?? { conversations: 0, unread: 0, waiting: 0, greetings: 0, total: 0 }
  const total = inbox?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <main className="ui-container ui-section">
      <section className="ui-card p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-3xl">
            <div className="ui-eyebrow">Admin / Support / Live Chat</div>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-text sm:text-4xl">
              SamoSell Help Inbox
            </h1>
            <p className="mt-3 text-sm leading-7 text-text-soft sm:text-base">
              Welcome მესიჯზე მომხმარებლის პასუხები აქ იყრის თავს. ყველა აქტიურ admin-ს შეუძლია ნახოს და უპასუხოს; მომხმარებელი პასუხს ყოველთვის SamoSell Help-ის სახელით მიიღებს.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/admin/support" className="ui-btn-secondary">
              Support Tickets
            </Link>
            <Link href="/admin" className="ui-btn-secondary">
              ადმინისტრირების მთავარი
            </Link>
          </div>
        </div>
      </section>

      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="მომხმარებლის საუბრები" value={counts.conversations} />
        <StatCard label="წაუკითხავი" value={counts.unread} />
        <StatCard label="პასუხს ელოდება" value={counts.waiting} />
        <StatCard label="ავტომატური მისალმებები" value={counts.greetings} />
      </section>

      <section className="ui-card mt-6 p-5 sm:p-6">
        <form className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px_auto]">
          <input
            name="q"
            defaultValue={q}
            className="ui-input"
            placeholder="სახელი, username, ქალაქი, ტექსტი…"
          />
          <select name="state" defaultValue={state} className="ui-input">
            {INBOX_VIEWS.map((view) => (
              <option key={view.value} value={view.value}>
                {view.label}
              </option>
            ))}
          </select>
          <button className="ui-btn-primary">გაფილტვრა</button>
        </form>
      </section>

      {error ? (
        <div className="mt-6 rounded-[1.2rem] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Live Support Inbox ვერ ჩაიტვირთა: {error.message}
        </div>
      ) : null}

      <section className="mt-6 space-y-3">
        {threads.length ? threads.map((thread) => {
          const customerLabel =
            thread.counterparty_full_name ||
            thread.counterparty_username ||
            "მომხმარებელი"
          const waiting =
            thread.customer_has_written && thread.last_message_sender_id === thread.buyer_id
          const unread = thread.unread_count ?? 0

          return (
            <Link
              key={thread.id}
              href={`/admin/support/chats/${thread.id}`}
              className={
                unread > 0
                  ? "ui-card block border-2 border-brand bg-brand-soft p-4 transition hover:bg-white sm:p-5"
                  : "ui-card block p-4 transition hover:border-brand/40 hover:bg-white sm:p-5"
              }
            >
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-brand-soft text-sm font-black text-brand">
                  {thread.counterparty_avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thread.counterparty_avatar_url}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    customerLabel.slice(0, 1).toLocaleUpperCase("ka-GE")
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate font-black text-text">{customerLabel}</h2>
                    {thread.counterparty_username ? (
                      <span className="text-xs text-text-soft">@{thread.counterparty_username}</span>
                    ) : null}
                    {unread > 0 ? (
                      <span className="rounded-full bg-brand px-2.5 py-1 text-[11px] font-black text-white">
                        {unread} ახალი
                      </span>
                    ) : null}
                    {!thread.customer_has_written ? (
                      <span className="rounded-full border border-line bg-white px-2.5 py-1 text-[11px] font-bold text-text-soft">
                        ავტომატური მისალმება
                      </span>
                    ) : waiting ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
                        პასუხს ელოდება
                      </span>
                    ) : (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                        გუნდის პასუხი გაგზავნილია
                      </span>
                    )}
                  </div>

                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-text-soft">
                    {compactText(thread.last_message_body)}
                  </p>

                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-soft">
                    {thread.counterparty_city ? <span>{thread.counterparty_city}</span> : null}
                    <span>{formatDate(thread.last_message_created_at || thread.sort_at)}</span>
                  </div>
                </div>
              </div>
            </Link>
          )
        }) : (
          <div className="ui-card border-dashed px-6 py-10 text-sm leading-7 text-text-soft">
            {state === "conversations" && !q
              ? "მომხმარებლის საუბარი ჯერ არ არის. ავტომატური მისალმებები ცალკე ფილტრშია."
              : "ამ ფილტრებით Live Support საუბარი ვერ მოიძებნა."}
          </div>
        )}
      </section>

      {pageCount > 1 ? (
        <nav aria-label="გვერდები" className="mt-6 flex items-center justify-between gap-3 text-sm">
          {page > 1 ? (
            <Link prefetch={false} href={inboxHref({ q, state, page: page - 1 })} className="ui-btn-secondary">
              ← წინა
            </Link>
          ) : <span />}
          <span className="text-text-soft">
            გვერდი {page} / {pageCount} · სულ {total}
          </span>
          {page < pageCount ? (
            <Link prefetch={false} href={inboxHref({ q, state, page: page + 1 })} className="ui-btn-secondary">
              შემდეგი →
            </Link>
          ) : <span />}
        </nav>
      ) : null}
    </main>
  )
}
