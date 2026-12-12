import Link from "next/link"
/* eslint-disable @next/next/no-img-element -- Moderation preview must inspect the direct Story asset without a new image transform. */
import AdminReviewCard from "@/components/moderation/AdminReviewCard"
import AdminUserReviewCard from "@/components/moderation/AdminUserReviewCard"
import { reviewStoryReportAction } from "@/app/moderation/actions"
import StatCard from "@/components/shared/StatCard"
import { requireAdminUser } from "@/lib/auth"
import { isReportStatus, MODERATION_NOTE_MAX_LENGTH } from "@/lib/moderation"
import { activeTargetCounts, reportTotals, loadReportQueue, type StoryReport } from "@/lib/moderation-queue"
import ModerationDecision from "@/components/moderation/ModerationDecision"
import type { ModerationAuditEntry } from "@/types/moderation"

type QueueKind = "all" | "listing" | "user" | "story"
type PriorityFilter = "all" | "high"
type AgeFilter = "all" | "overdue"
type SortMode = "priority" | "newest" | "oldest"

function flashLabel(value?: string) {
  switch (value) {
    case "reviewing":
      return "რეპორტი გადავიდა განხილვაში."
    case "resolved":
      return "რეპორტი მონიშნულია მოგვარებულად."
    case "dismissed":
      return "რეპორტი უარყოფილია."
    case "hide_story":
      return "სთორი დამალულია."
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
  cursor,
}: {
  kind: QueueKind
  status: string
  priority: PriorityFilter
  age: AgeFilter
  sort: SortMode
  q: string
  cursor?: string
}) {
  const params = new URLSearchParams({ kind, status })
  if (priority === "high") params.set("priority", "high")
  if (age === "overdue") params.set("age", "overdue")
  if (sort !== "priority") params.set("sort", sort)
  if (q) params.set("q", q)
  if (cursor) params.set("cursor", cursor)
  return `/admin/reports?${params.toString()}`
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
    cursor?: string | string[]
    error?: string | string[]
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
  const errorMessage = typeof params.error === "string" ? params.error.slice(0, 250) : ""
  const cursor = typeof params.cursor === "string" ? params.cursor : ""
  const { supabase } = await requireAdminUser("/dashboard")
  const referenceTime = new Date().toISOString()
  const overdueCutoff = new Date(
    new Date(referenceTime).getTime() - 24 * 60 * 60 * 1000,
  ).toISOString()
  const [totals, queuePage, auditResponse] = await Promise.all([
    reportTotals(supabase, overdueCutoff),
    loadReportQueue(supabase, {
      kind, status, priority, sort, q, cursor,
      overdueBefore: age === "overdue" ? overdueCutoff : null,
    }),
    supabase
      .from("moderation_audit_log")
      .select(
        "id, report_kind, report_id, action, target_listing_id, target_user_id, metadata, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(10),
  ])

  const queueError = queuePage.error
  const queue = queuePage.entries
  const queuePath = reportsHref({ kind, status, priority, age, sort, q: rawQuery, cursor: queuePage.current })

  const storyPaths = queue.filter(entry => entry.kind === "story").map(entry => entry.item.media_path)
  const [listingTargetCounts, userTargetCounts, { data: signedMedia }] = await Promise.all([
    activeTargetCounts(supabase, "listing", queue),
    activeTargetCounts(supabase, "user", queue),
    storyPaths.length ? supabase.storage.from("story-media").createSignedUrls(storyPaths, 60) : { data: [] },
  ])
  const mediaUrls = new Map((signedMedia ?? []).map(row => [row.path, row.signedUrl]))
  function renderStoryReport(report: StoryReport) {
    const mediaUrl = mediaUrls.get(report.media_path) ?? undefined
    const target = report.owner_username ? `@${report.owner_username}` : report.owner_full_name || report.story_owner_id
    return (
      <article key={`story-${report.id}`} className="ui-card p-5">
        <div className="grid gap-5 sm:grid-cols-[140px_1fr]">
          <div className="aspect-[9/16] overflow-hidden rounded-2xl bg-neutral-900">
            {report.media_type === "video"
              ? <video src={mediaUrl} controls className="h-full w-full object-cover" />
              : <img src={mediaUrl} alt="რეპორტირებული Story" className="h-full w-full object-cover" />}
          </div>
          <div>
            <div className="ui-eyebrow">Story რეპორტი · {report.status}</div>
            <h2 className="mt-2 text-xl font-black">{target}</h2>
            <p className="mt-3 text-sm"><strong>მიზეზი:</strong> {report.reason}</p>
            {report.details && <p className="mt-2 text-sm text-text-soft">{report.details}</p>}
            {report.caption && <p className="mt-2 rounded-xl bg-surface-alt p-3 text-sm">{report.caption}</p>}
            {["open", "reviewing"].includes(report.status) && (
              <form action={reviewStoryReportAction} className="mt-4 space-y-3">
                <input type="hidden" name="reportId" value={report.id} />
                <input type="hidden" name="queuePath" value={queuePath} />
                <textarea name="moderationNote" maxLength={MODERATION_NOTE_MAX_LENGTH}
                  defaultValue={report.moderation_note ?? ""} aria-label="მოდერატორის შენიშვნა"
                  placeholder="მოდერატორის შენიშვნა" className="w-full rounded-xl border border-line p-3 text-sm" />
                <ModerationDecision kind="story" id={report.id} status={report.status} target={target} />
              </form>
            )}
          </div>
        </div>
      </article>
    )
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

      {errorMessage ? (
        <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMessage}
        </div>
      ) : flashRaw ? (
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
          value={totals.open}
        />
        <StatCard
          label="მიმდინარე დამუშავება"
          value={totals.reviewing}
        />
        <StatCard label="მაღალი რისკის აქტიური" value={totals.high} />
        <StatCard label="24 საათზე მეტი ლოდინი" value={totals.overdue} />
        <StatCard
          label="მოგვარებული"
          value={totals.resolved}
        />
        <StatCard
          label="უარყოფილი"
          value={totals.dismissed}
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
                queuePath={queuePath}
                item={entry.item}
                relatedOpenReports={listingTargetCounts.get(entry.item.seller_id) ?? 1}
                referenceTime={referenceTime}
              />
            ) : entry.kind === "user" ? (
              <AdminUserReviewCard
                key={`user-${entry.item.id}`}
                queuePath={queuePath}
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
            {queue.length > 0 && <>ნაჩვენებია {queuePage.start + 1}–{queuePage.start + queue.length} / </>}სულ {queuePage.total}
          </span>
          <div className="flex gap-2">
            {queuePage.previous ? (
              <Link className="ui-btn-secondary" href={reportsHref({ kind, status, priority, age, sort, q: rawQuery, cursor: queuePage.previous })}>
                ← წინა
              </Link>
            ) : null}
            {queuePage.next ? (
              <Link className="ui-btn-secondary" href={reportsHref({ kind, status, priority, age, sort, q: rawQuery, cursor: queuePage.next })}>
                შემდეგი →
              </Link>
            ) : null}
          </div>
        </nav>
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
