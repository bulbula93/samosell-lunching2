import Link from "next/link"
/* eslint-disable @next/next/no-img-element -- Moderation preview must inspect the direct Story asset without a new image transform. */
import AdminReviewCard from "@/components/moderation/AdminReviewCard"
import AdminUserReviewCard from "@/components/moderation/AdminUserReviewCard"
import { reviewStoryReportAction } from "@/app/moderation/actions"
import StatCard from "@/components/shared/StatCard"
import { requireAdminUser } from "@/lib/auth"
import {
  isReportStatus,
  reportPriority,
  type ModerationPriority,
} from "@/lib/moderation"
import { buildModerationQueue, moderationSearchText } from "@/lib/moderation-queue"
import type {
  AdminListingReport,
  AdminUserReport,
  ModerationAuditEntry,
} from "@/types/moderation"

const PAGE_SIZE = 30
const TRIAGE_SCAN_LIMIT = 5000
// The whole filtered queue is loaded (up to this cap) before sorting and paging.
const QUEUE_SCAN_LIMIT = 2000

const LISTING_REPORT_SELECT =
  "id, listing_id, reporter_id, seller_id, reason, details, status, moderation_note, reviewed_by, reviewed_at, created_at, updated_at, listing_slug, listing_title, listing_status, price, currency, cover_image_url, reporter_username, reporter_full_name, seller_username, seller_full_name, seller_is_suspended"
const USER_REPORT_SELECT =
  "id, reporter_id, reported_user_id, context_listing_id, reason, details, status, moderation_note, reviewed_by, reviewed_at, created_at, updated_at, reporter_username, reporter_full_name, reported_username, reported_full_name, reported_avatar_url, reported_is_suspended, context_listing_slug, context_listing_title, context_listing_status"

type QueueKind = "all" | "listing" | "user" | "story"
type StoryReport = { id: string; story_id: string; story_owner_id: string; reason: string; details: string; status: string; media_path: string; media_type: string; caption: string | null; owner_username: string | null; created_at: string }
type PriorityFilter = "all" | "high"
type AgeFilter = "all" | "overdue"
type SortMode = "priority" | "newest" | "oldest"
type QueueEntry =
  | { kind: "listing"; item: AdminListingReport; priority: ModerationPriority; searchText: string }
  | { kind: "user"; item: AdminUserReport; priority: ModerationPriority; searchText: string }
  | { kind: "story"; item: StoryReport; priority: ModerationPriority; searchText: string }

function flashLabel(value?: string) {
  switch (value) {
    case "reviewing":
      return "რეპორტი გადავიდა განხილვაში."
    case "resolved":
      return "რეპორტი მონიშნულია მოგვარებულად."
    case "dismissed":
      return "რეპორტი უარყოფილია."
    case "hide_listing":
      return "განცხადება დამალულია."
    case "suspend_user":
      return "მომხმარებელი შეიზღუდა და მისი აქტიური განცხადებები დაარქივდა."
    case "restored":
      return "მომხმარებელს შეზღუდვა მოეხსნა."
    default:
      return value || ""
  }
}

function auditActionLabel(value: string) {
  switch (value) {
    case "mark_reviewing":
      return "განხილვაში გადაყვანა"
    case "resolve":
      return "მოგვარება"
    case "dismiss":
      return "უარყოფა"
    case "hide_listing":
      return "განცხადების დამალვა"
    case "suspend_user":
      return "მომხმარებლის შეზღუდვა"
    case "restore_user":
      return "მომხმარებლის აღდგენა"
    default:
      return value
  }
}

function reportsHref({
  kind,
  status,
  priority,
  age,
  sort,
  q,
  page = 1,
}: {
  kind: QueueKind
  status: string
  priority: PriorityFilter
  age: AgeFilter
  sort: SortMode
  q: string
  page?: number
}) {
  const params = new URLSearchParams({ kind, status })
  if (priority === "high") params.set("priority", "high")
  if (age === "overdue") params.set("age", "overdue")
  if (sort !== "priority") params.set("sort", sort)
  if (q) params.set("q", q)
  if (page > 1) params.set("page", String(page))
  return `/admin/reports?${params.toString()}`
}

function incrementCount(map: Map<string, number>, key?: string | null) {
  if (!key) return
  map.set(key, (map.get(key) ?? 0) + 1)
}

const statusTabs = [
  { key: "open", label: "ახალი" },
  { key: "reviewing", label: "მიმდინარე" },
  { key: "resolved", label: "დასრულებული" },
  { key: "dismissed", label: "უარყოფილი" },
  { key: "all", label: "ყველა" },
] as const

const kindTabs: Array<{ key: QueueKind; label: string }> = [
  { key: "all", label: "ყველა სიგნალი" },
  { key: "listing", label: "განცხადებები" },
  { key: "user", label: "მომხმარებლები" },
  { key: "story", label: "Stories" },
]

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams?: Promise<{
    status?: string | string[]
    kind?: string | string[]
    priority?: string | string[]
    age?: string | string[]
    sort?: string | string[]
    q?: string | string[]
    page?: string | string[]
    flash?: string | string[]
  }>
}) {
  const params = (await searchParams) ?? {}
  const requestedStatus =
    typeof params.status === "string" ? params.status : "open"
  const status =
    requestedStatus === "all" || isReportStatus(requestedStatus)
      ? requestedStatus
      : "open"
  const requestedKind = typeof params.kind === "string" ? params.kind : "all"
  const kind: QueueKind =
    requestedKind === "listing" || requestedKind === "user" || requestedKind === "story" ? requestedKind : "all"
  const priority: PriorityFilter = params.priority === "high" ? "high" : "all"
  const age: AgeFilter = params.age === "overdue" ? "overdue" : "all"
  const requestedSort = typeof params.sort === "string" ? params.sort : "priority"
  const sort: SortMode =
    requestedSort === "newest" || requestedSort === "oldest" ? requestedSort : "priority"
  const rawQuery = typeof params.q === "string" ? params.q : ""
  const q = rawQuery.trim().toLocaleLowerCase("ka-GE").slice(0, 100)
  const flashRaw = typeof params.flash === "string" ? params.flash : ""
  const requestedPage = typeof params.page === "string" ? Number.parseInt(params.page, 10) : 1
  const statusList = status === "all" ? ["open", "reviewing", "resolved", "dismissed"] : [status]
  const { supabase } = await requireAdminUser("/dashboard")
  const referenceTime = new Date().toISOString()
  const overdueCutoff = new Date(
    new Date(referenceTime).getTime() - 24 * 60 * 60 * 1000,
  ).toISOString()
  // Each source is filtered by status (and age) in the database and loaded in full up to
  // QUEUE_SCAN_LIMIT, so sorting and paging below see the whole queue, not a first slice.
  const emptyRows = Promise.resolve({ data: [], error: null })
  const ageStatuses = age === "overdue" ? statusList.filter((value) => value === "open" || value === "reviewing") : statusList
  let storyReportsQuery = supabase.from("admin_story_reports")
    .select("id, story_id, story_owner_id, reason, details, status, media_path, media_type, caption, owner_username, owner_full_name, created_at")
    .in("status", ageStatuses)
  let listingReportsQuery = supabase
    .from("admin_listing_reports")
    .select(LISTING_REPORT_SELECT)
    .in("status", ageStatuses)
  let userReportsQuery = supabase
    .from("admin_user_reports")
    .select(USER_REPORT_SELECT)
    .in("status", ageStatuses)
  if (age === "overdue") {
    storyReportsQuery = storyReportsQuery.lte("created_at", overdueCutoff)
    listingReportsQuery = listingReportsQuery.lte("created_at", overdueCutoff)
    userReportsQuery = userReportsQuery.lte("created_at", overdueCutoff)
  }
  const ascending = sort === "oldest"

  const [
    listingReportsResponse,
    userReportsResponse,
    listingOpen,
    listingReviewing,
    listingResolved,
    listingDismissed,
    userOpen,
    userReviewing,
    userResolved,
    userDismissed,
    listingActiveSignals,
    userActiveSignals,
    auditResponse,
    storyReportsResponse,
    storyCountsResponse,
    storyOpen, storyReviewing, storyResolved, storyDismissed,
  ] = await Promise.all([
    ageStatuses.length > 0 && (kind === "all" || kind === "listing")
      ? listingReportsQuery.order("created_at", { ascending }).limit(QUEUE_SCAN_LIMIT)
      : emptyRows,
    ageStatuses.length > 0 && (kind === "all" || kind === "user")
      ? userReportsQuery.order("created_at", { ascending }).limit(QUEUE_SCAN_LIMIT)
      : emptyRows,
    supabase.from("listing_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("listing_reports").select("id", { count: "exact", head: true }).eq("status", "reviewing"),
    supabase.from("listing_reports").select("id", { count: "exact", head: true }).eq("status", "resolved"),
    supabase.from("listing_reports").select("id", { count: "exact", head: true }).eq("status", "dismissed"),
    supabase.from("user_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("user_reports").select("id", { count: "exact", head: true }).eq("status", "reviewing"),
    supabase.from("user_reports").select("id", { count: "exact", head: true }).eq("status", "resolved"),
    supabase.from("user_reports").select("id", { count: "exact", head: true }).eq("status", "dismissed"),
    supabase
      .from("admin_listing_reports")
      .select("seller_id, reason, status, created_at")
      .in("status", ["open", "reviewing"])
      .limit(TRIAGE_SCAN_LIMIT),
    supabase
      .from("admin_user_reports")
      .select("reported_user_id, reason, status, created_at")
      .in("status", ["open", "reviewing"])
      .limit(TRIAGE_SCAN_LIMIT),
    supabase
      .from("moderation_audit_log")
      .select(
        "id, report_kind, report_id, action, target_listing_id, target_user_id, metadata, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(10),
    ageStatuses.length > 0 && (kind === "all" || kind === "story")
      ? storyReportsQuery.order("created_at", { ascending }).limit(QUEUE_SCAN_LIMIT)
      : emptyRows,
    supabase.from("story_reports").select("status, reason, story_owner_id, created_at").in("status", ["open", "reviewing"]).limit(TRIAGE_SCAN_LIMIT),
    supabase.from("story_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("story_reports").select("id", { count: "exact", head: true }).eq("status", "reviewing"),
    supabase.from("story_reports").select("id", { count: "exact", head: true }).eq("status", "resolved"),
    supabase.from("story_reports").select("id", { count: "exact", head: true }).eq("status", "dismissed"),

  ])

  const queueError =
    listingReportsResponse.error ||
    userReportsResponse.error ||
    listingOpen.error ||
    listingReviewing.error ||
    listingResolved.error ||
    listingDismissed.error ||
    userOpen.error ||
    userReviewing.error ||
    userResolved.error ||
    userDismissed.error ||
    listingActiveSignals.error ||
    userActiveSignals.error ||
    storyReportsResponse.error ||
    storyCountsResponse.error || storyOpen.error || storyReviewing.error || storyResolved.error || storyDismissed.error

  const storyReports = (storyReportsResponse.data ?? []) as StoryReport[]
  const storyCounts = storyCountsResponse.data ?? []
  const listingReports = (listingReportsResponse.data ?? []) as AdminListingReport[]
  const userReports = (userReportsResponse.data ?? []) as AdminUserReport[]
  const listingTargetCounts = new Map<string, number>()
  const userTargetCounts = new Map<string, number>()

  for (const row of listingActiveSignals.data ?? []) incrementCount(listingTargetCounts, row.seller_id)
  for (const row of userActiveSignals.data ?? []) incrementCount(userTargetCounts, row.reported_user_id)

  const overdueCutoffTime = new Date(overdueCutoff).getTime()
  const overdueActiveCount =
    (listingActiveSignals.data ?? []).filter(
      (row) => row.created_at && new Date(row.created_at).getTime() <= overdueCutoffTime,
    ).length +
    (userActiveSignals.data ?? []).filter(
      (row) => row.created_at && new Date(row.created_at).getTime() <= overdueCutoffTime,
    ).length +
    storyCounts.filter(
      (row) => row.created_at && new Date(row.created_at).getTime() <= overdueCutoffTime,
    ).length

  const highPriorityActiveCount =
    (listingActiveSignals.data ?? []).filter(
      (row) => reportPriority("listing", row.reason) === "high",
    ).length +
    (userActiveSignals.data ?? []).filter(
      (row) => reportPriority("user", row.reason) === "high",
    ).length + storyCounts.filter(row => ["open", "reviewing"].includes(row.status) && reportPriority("story", row.reason) === "high").length

  const scanLimitReached = [listingReports, userReports, storyReports].some((rows) => rows.length >= QUEUE_SCAN_LIMIT)
  const allEntries: QueueEntry[] = [
    ...listingReports.map((item) => ({
      kind: "listing" as const,
      item,
      priority: reportPriority("listing", item.reason),
      searchText: moderationSearchText([
        item.listing_title, item.listing_slug, item.reporter_username, item.reporter_full_name,
        item.seller_username, item.seller_full_name, item.reason, item.details,
      ]),
    })),
    ...userReports.map((item) => ({
      kind: "user" as const,
      item,
      priority: reportPriority("user", item.reason),
      searchText: moderationSearchText([
        item.reported_username, item.reported_full_name, item.reporter_username, item.reporter_full_name,
        item.context_listing_title, item.reason, item.details,
      ]),
    })),
    ...storyReports.map((item) => ({
      kind: "story" as const,
      item,
      priority: reportPriority("story", item.reason),
      searchText: moderationSearchText([item.owner_username, item.caption, item.reason, item.details]),
    })),
  ]
  const queuePage = buildModerationQueue(allEntries, {
    kind,
    priority,
    age,
    sort,
    q,
    overdueCutoffMs: new Date(overdueCutoff).getTime(),
    page: Number.isFinite(requestedPage) ? requestedPage : 1,
    pageSize: PAGE_SIZE,
  })
  const queue = queuePage.items

  const storyPaths = queue.filter(entry => entry.kind === "story").map(entry => entry.item.media_path)
  const { data: signedMedia } = storyPaths.length ? await supabase.storage.from("story-media").createSignedUrls(storyPaths, 60) : { data: [] }
  const mediaUrls = new Map((signedMedia ?? []).map(row => [row.path, row.signedUrl]))
  function renderStoryReport(report: StoryReport) {
    const mediaUrl = mediaUrls.get(report.media_path) ?? undefined
    return <article key={`story-${report.id}`} className="ui-card p-5"><div className="grid gap-5 sm:grid-cols-[140px_1fr]"><div className="aspect-[9/16] overflow-hidden rounded-2xl bg-neutral-900">{report.media_type === "video" ? <video src={mediaUrl} controls className="h-full w-full object-cover" /> : <img src={mediaUrl} alt="რეპორტირებული Story" className="h-full w-full object-cover" />}</div><div><div className="ui-eyebrow">Story რეპორტი · {report.status}</div><h2 className="mt-2 text-xl font-black">@{report.owner_username || "მომხმარებელი"}</h2><p className="mt-3 text-sm"><strong>მიზეზი:</strong> {report.reason}</p>{report.details ? <p className="mt-2 text-sm text-text-soft">{report.details}</p> : null}{report.caption ? <p className="mt-2 rounded-xl bg-surface-alt p-3 text-sm">{report.caption}</p> : null}{["open", "reviewing"].includes(report.status) ? <form action={reviewStoryReportAction} className="mt-4 space-y-3"><input type="hidden" name="reportId" value={report.id}/><textarea name="moderationNote" maxLength={1000} placeholder="მოდერატორის შენიშვნა" className="w-full rounded-xl border border-line p-3 text-sm"/><div className="flex flex-wrap gap-2">{[["reviewing","განხილვაში"],["resolved","მოგვარება"],["dismissed","უარყოფა"],["hide_story","Story-ის დამალვა"],["suspend_user","მომხმარებლის შეზღუდვა"]].map(([value,label]) => <button key={value} name="decision" value={value} className={value === "hide_story" || value === "suspend_user" ? "rounded-xl bg-red-700 px-3 py-2 text-sm font-bold text-white" : "ui-btn-secondary"}>{label}</button>)}</div></form> : null}</div></div></article>
  }

  const auditEntries = (auditResponse.data ?? []) as ModerationAuditEntry[]

  return (
    <main className="ui-container ui-section">
      <section className="ui-card p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-3xl">
            <div className="ui-eyebrow">მოდერაცია</div>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-text sm:text-4xl">
              უსაფრთხოების სიგნალები
            </h1>
            <p className="mt-3 text-sm leading-7 text-text-soft sm:text-base">
              განცხადების, მომხმარებლისა და Story-ის რეპორტები ერთ რიგში იკრიბება. მაღალი რისკის მიზეზები ზემოთ გადადის, ხოლო ერთსა და იმავე ანგარიშზე განმეორებითი აქტიური სიგნალები ცალკე მონიშვნით ჩანს. ყველა მოდერაციის მოქმედება audit log-ში ინახება.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link href="/admin" className="ui-btn-secondary">
              ადმინისტრირების მთავარი
            </Link>
            <Link href="/admin/boosts" className="ui-btn-secondary">
              boost-ების მართვა
            </Link>
          </div>
        </div>
      </section>

      {flashRaw ? (
        <div
          role="status"
          className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {flashLabel(flashRaw)}
        </div>
      ) : null}

      {queueError ? (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          მოდერაციის რიგის ჩატვირთვა ვერ მოხერხდა. განაახლე გვერდი და სცადე ხელახლა.
        </div>
      ) : null}

      <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatCard
          label="ახალი რეპორტები"
          value={(listingOpen.count ?? 0) + (userOpen.count ?? 0) + (storyOpen.count ?? 0)}
        />
        <StatCard
          label="მიმდინარე დამუშავება"
          value={(listingReviewing.count ?? 0) + (userReviewing.count ?? 0) + (storyReviewing.count ?? 0)}
        />
        <StatCard label="მაღალი რისკის აქტიური" value={highPriorityActiveCount} />
        <StatCard label="24სთ+ backlog" value={overdueActiveCount} />
        <StatCard
          label="მოგვარებული"
          value={(listingResolved.count ?? 0) + (userResolved.count ?? 0) + (storyResolved.count ?? 0)}
        />
        <StatCard
          label="უარყოფილი"
          value={(listingDismissed.count ?? 0) + (userDismissed.count ?? 0) + (storyDismissed.count ?? 0)}
        />
      </section>

      <section className="mt-6 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="text-sm font-black text-text">Queue ფილტრები</div>

        <form className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="status" value={status} />
          <input type="hidden" name="priority" value={priority} />
          <input
            name="q"
            defaultValue={rawQuery}
            className="ui-input"
            placeholder="ძებნა seller, reporter, listing ან მიზეზით"
          />
          <select name="age" defaultValue={age} className="ui-input">
            <option value="all">ყველა ასაკი</option>
            <option value="overdue">მხოლოდ 24სთ+</option>
          </select>
          <select name="sort" defaultValue={sort} className="ui-input">
            <option value="priority">პრიორიტეტით</option>
            <option value="newest">უახლესი ჯერ</option>
            <option value="oldest">უძველესი ჯერ</option>
          </select>
          <button className="ui-btn-primary">გამოყენება</button>
        </form>

        <nav aria-label="რეპორტის ტიპი" className="mt-4 flex flex-wrap gap-3">
          {kindTabs.map((tab) => (
            <Link
              key={tab.key}
              href={reportsHref({ kind: tab.key, status, priority, age, sort, q: rawQuery })}
              aria-current={kind === tab.key ? "page" : undefined}
              className={kind === tab.key ? "ui-pill-soft" : "ui-pill"}
            >
              {tab.label}
            </Link>
          ))}
        </nav>

        <nav aria-label="რეპორტის სტატუსი" className="mt-3 flex flex-wrap gap-3">
          {statusTabs.map((tab) => (
            <Link
              key={tab.key}
              href={reportsHref({ kind, status: tab.key, priority, age, sort, q: rawQuery })}
              aria-current={status === tab.key ? "page" : undefined}
              className={status === tab.key ? "ui-pill-soft" : "ui-pill"}
            >
              {tab.label}
            </Link>
          ))}
        </nav>

        <nav aria-label="რისკის პრიორიტეტი" className="mt-3 flex flex-wrap gap-3">
          <Link
            href={reportsHref({ kind, status, priority: "all", age, sort, q: rawQuery })}
            aria-current={priority === "all" ? "page" : undefined}
            className={priority === "all" ? "ui-pill-soft" : "ui-pill"}
          >
            ყველა პრიორიტეტი
          </Link>
          <Link
            href={reportsHref({ kind, status, priority: "high", age, sort, q: rawQuery })}
            aria-current={priority === "high" ? "page" : undefined}
            className={priority === "high" ? "ui-pill-soft" : "ui-pill"}
          >
            მხოლოდ მაღალი რისკი
          </Link>
        </nav>
      </section>

      <section aria-label="მოდერაციის ერთიანი რიგი" className="mt-6 space-y-5">
        {!queueError && queue.length > 0 ? (
          queue.map((entry) =>
            entry.kind === "listing" ? (
              <AdminReviewCard
                key={`listing-${entry.item.id}`}
                item={entry.item}
                relatedOpenReports={listingTargetCounts.get(entry.item.seller_id) ?? 1}
                referenceTime={referenceTime}
              />
            ) : entry.kind === "user" ? (
              <AdminUserReviewCard
                key={`user-${entry.item.id}`}
                item={entry.item}
                relatedOpenReports={userTargetCounts.get(entry.item.reported_user_id) ?? 1}
                referenceTime={referenceTime}
              />
            ) : renderStoryReport(entry.item),
          )
        ) : !queueError ? (
          <div className="ui-card border-dashed px-6 py-12 text-center text-sm text-text-soft">
            ამ ფილტრში რეპორტები არ მოიძებნა.
          </div>
        ) : null}
      </section>

      {!queueError && queuePage.total > 0 ? (
        <nav aria-label="რიგის გვერდები" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-text-soft">
            ნაჩვენებია {queuePage.firstIndex + 1}–{queuePage.firstIndex + queue.length} / სულ {queuePage.total}
          </span>
          <div className="flex gap-2">
            {queuePage.page > 1 ? (
              <Link className="ui-btn-secondary" href={reportsHref({ kind, status, priority, age, sort, q: rawQuery, page: queuePage.page - 1 })}>
                ← წინა
              </Link>
            ) : null}
            {queuePage.page < queuePage.pageCount ? (
              <Link className="ui-btn-secondary" href={reportsHref({ kind, status, priority, age, sort, q: rawQuery, page: queuePage.page + 1 })}>
                შემდეგი →
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
      {scanLimitReached ? (
        <p role="note" className="mt-3 text-sm text-amber-800">
          რიგში {QUEUE_SCAN_LIMIT}-ზე მეტი ჩანაწერია ერთ ტიპში. დააზუსტე სტატუსი ან ტიპი, რომ ყველა მათგანი ნახო.
        </p>
      ) : null}

      <section aria-labelledby="moderation-audit-heading" className="mt-10">
        <div className="ui-card p-6">
          <div className="ui-eyebrow">Audit log</div>
          <h2
            id="moderation-audit-heading"
            className="mt-3 text-2xl font-black text-text"
          >
            ბოლო მოდერაციის მოქმედებები
          </h2>

          {auditResponse.error ? (
            <p role="alert" className="mt-4 text-sm text-red-700">
              audit log-ის ჩატვირთვა ვერ მოხერხდა.
            </p>
          ) : auditEntries.length > 0 ? (
            <ol className="mt-5 divide-y divide-line">
              {auditEntries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <span className="font-semibold text-text">
                    {auditActionLabel(entry.action)}
                  </span>
                  <span className="text-text-soft">
                    {entry.report_kind === "listing"
                      ? "განცხადების რეპორტი"
                      : entry.report_kind === "story" ? "Story რეპორტი" : "მომხმარებლის რეპორტი"}{" "}
                    · {new Date(entry.created_at).toLocaleString("ka-GE")}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-4 text-sm text-text-soft">
              მოდერაციის მოქმედებები ჯერ არ შესრულებულა.
            </p>
          )}
        </div>
      </section>
    </main>
  )
}
