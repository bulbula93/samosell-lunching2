import type { requireAdminUser } from "@/lib/auth"
import { highPriorityReasons, reportPriority, reportPriorityScore, type ModerationPriority } from "@/lib/moderation"
import type { AdminListingReport, AdminUserReport } from "@/types/moderation"

const PAGE_SIZE = 30
const sources = {
  listing: {
    table: "admin_listing_reports",
    select: "id, listing_id, reporter_id, seller_id, reason, details, status, moderation_note, reviewed_by, reviewed_at, created_at, updated_at, listing_slug, listing_title, listing_status, price, currency, cover_image_url, reporter_username, reporter_full_name, seller_username, seller_full_name, seller_is_suspended",
    search: ["listing_title", "listing_slug", "reporter_username", "reporter_full_name", "seller_username", "seller_full_name"],
  },
  user: {
    table: "admin_user_reports",
    select: "id, reporter_id, reported_user_id, context_listing_id, reason, details, status, moderation_note, reviewed_by, reviewed_at, created_at, updated_at, reporter_username, reporter_full_name, reported_username, reported_full_name, reported_avatar_url, reported_is_suspended, context_listing_slug, context_listing_title, context_listing_status",
    search: ["reported_username", "reported_full_name", "reporter_username", "reporter_full_name", "context_listing_title"],
  },
  story: {
    table: "admin_story_reports",
    select: "id, story_id, story_owner_id, reason, details, status, moderation_note, media_path, media_type, caption, owner_username, owner_full_name, created_at",
    search: ["owner_username", "owner_full_name", "reporter_username", "caption"],
  },
}

type Kind = keyof typeof sources
type Client = Awaited<ReturnType<typeof requireAdminUser>>["supabase"]
export type StoryReport = {
  story_owner_id: string
  id: string
  owner_username: string | null
  owner_full_name: string | null
  status: string
  created_at: string
  reason: string
  details: string | null
  caption: string | null
  media_type: string
  media_path: string
  moderation_note: string | null
}
type Entry =
  | { kind: "listing"; item: AdminListingReport }
  | { kind: "user"; item: AdminUserReport }
  | { kind: "story"; item: StoryReport }

type Filters = {
  kind: Kind | "all"
  priority: "all" | "high"
  status: string
  sort: "priority" | "newest" | "oldest"
  overdueBefore: string | null
  q: string
  cursor: string
}

// Quote the entire ILIKE operand for PostgREST. Punctuation in names and text
// cannot add another filter, and underscores in usernames stay literal.
function searchFilter(kind: Kind, q: string) {
  const pattern = JSON.stringify("%" + q.replace(/[\\%_]/g, "\\$&") + "%")
  return [...sources[kind].search, "reason", "details"].map(field => `${field}.ilike.${pattern}`).join(",")
}

// Merge independently ordered windows. Even a deep page needs at most 30
// records per source and tier. Each offset counts only rows already displayed.
export async function loadReportQueue(supabase: Client, filters: Filters) {
  const { kind, priority, sort, status, overdueBefore, q, cursor } = filters
  const kinds: Kind[] = kind === "all" ? ["listing", "user", "story"] : [kind]
  const tiers: (ModerationPriority | "all")[] = priority === "high"
    ? ["high"] : sort === "priority" ? ["high", "normal"] : ["all"]
  const streams = kinds.flatMap(kind => tiers.map(tier => ({ kind, tier })))
  const validCursor = /^p?\d{1,9}(\.\d{1,9}){0,5}$/.test(cursor)
    && cursor.split(".").length === streams.length
  const offsets = validCursor ? cursor.replace(/^p/, "").split(".").map(Number) : streams.map(() => 0)
  const backwards = validCursor && cursor.startsWith("p") && offsets.some(Boolean)
  const windows = await Promise.all(streams.map(async ({ kind, tier }, index) => {
    const source = sources[kind]
    function query(head: boolean) {
      let request = supabase.from(source.table).select(source.select, { count: "exact", head })
      if (status !== "all") request = request.eq("status", status)
      if (overdueBefore) request = request.in("status", ["open", "reviewing"]).lte("created_at", overdueBefore)
      if (tier === "high") request = request.in("reason", highPriorityReasons(kind))
      if (tier === "normal") request = request.not("reason", "in", `(${highPriorityReasons(kind).join(",")})`)
      if (q) request = request.or(searchFilter(kind, q))
      return request
    }

    const start = backwards ? Math.max(0, offsets[index] - PAGE_SIZE) : offsets[index]
    const end = backwards ? offsets[index] - 1 : start + PAGE_SIZE - 1
    let response = end < start ? await query(true) : await query(false)
      .order("created_at", { ascending: sort === "oldest" })
      .order("id", { ascending: true })
      .range(start, end)
    // Another moderator can remove a row while we are paging.
    if (response.error?.code === "PGRST103") response = await query(true)
    const entries = (response.data ?? []).map(item => ({
      ...({ kind, item } as unknown as Entry),
      stream: index,
    }))
    return { entries, count: response.count ?? 0, error: response.error }
  }))

  const rows = windows.flatMap(window => window.entries)
  rows.sort((a, b) => {
    if (sort === "priority") {
      const diff = reportPriorityScore(reportPriority(b.kind, b.item.reason))
        - reportPriorityScore(reportPriority(a.kind, a.item.reason))
      if (diff) return diff
    }
    // Keep PostgreSQL's sub-millisecond precision in ties.
    const time = a.item.created_at.localeCompare(b.item.created_at)
    return (sort === "oldest" ? time : -time) || a.item.id.localeCompare(b.item.id) || a.stream - b.stream
  })
  const entries = backwards ? rows.slice(-PAGE_SIZE) : rows.slice(0, PAGE_SIZE)
  const before = windows.map((window, i) => Math.min(offsets[i], window.count))
  if (backwards) for (const row of entries) before[row.stream]--
  const after = [...before]
  for (const row of entries) after[row.stream]++
  const start = before.reduce((a, b) => a + b, 0)
  const total = windows.reduce((sum, window) => sum + window.count, 0)
  return {
    entries, total, start,
    previous: start ? "p" + before.join(".") : null,
    next: start + entries.length < total ? after.join(".") : null,
    current: start ? before.join(".") : "",
    error: windows.some(window => window.error),
  }
}

// Counts must cover the same queue as the filters, independently of PostgREST's row limit.
export async function reportTotals(supabase: Client, overdueBefore: string) {
  const kinds: Kind[] = ["listing", "user", "story"]
  const totals = await Promise.all(kinds.map(async kind => {
    const count = () => supabase.from(`${kind}_reports`).select("id", { head: true, count: "exact" })
    const active = () => count().in("status", ["open", "reviewing"])
    return Promise.all([
      count().eq("status", "open"),
      count().eq("status", "reviewing"),
      count().eq("status", "resolved"),
      count().eq("status", "dismissed"),
      active().in("reason", highPriorityReasons(kind)),
      active().lte("created_at", overdueBefore),
    ])
  }))
  function total(index: number) {
    if (totals.some(rows => rows[index].error || rows[index].count === null)) return "—"
    return totals.reduce((sum, rows) => sum + (rows[index].count ?? 0), 0)
  }
  return { open: total(0), reviewing: total(1), resolved: total(2), dismissed: total(3), high: total(4), overdue: total(5) }
}

// Fetch related reports only for the accounts visible on this page.
export async function activeTargetCounts(supabase: Client, kind: "listing" | "user", entries: Entry[]) {
  const ids = new Set<string>()
  for (const entry of entries) {
    if (entry.kind === kind) ids.add(entry.kind === "listing" ? entry.item.seller_id : entry.item.reported_user_id)
  }
  const counts = new Map<string, number>()
  if (!ids.size) return counts
  const field = kind === "listing" ? "seller_id" : "reported_user_id"
  let offset = 0
  while (true) {
    const { data, count, error } = await supabase.from(sources[kind].table)
      .select(field, { count: "exact" })
      .in("status", ["open", "reviewing"])
      .in(field, [...ids])
      .order("id")
      .range(offset, offset + 499)
    if (error) return new Map<string, number>()
    if (!data?.length) break
    for (const row of data) {
      const id = "seller_id" in row ? row.seller_id : row.reported_user_id
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    offset += data.length
    if (count === null || offset >= count) break
  }
  return counts
}
