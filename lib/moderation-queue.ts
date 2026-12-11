import { reportPriorityScore, type ModerationPriority } from "@/lib/moderation"

export type QueueKindFilter = "all" | "listing" | "user" | "story"
export type QueuePriorityFilter = "all" | "high"
export type QueueAgeFilter = "all" | "overdue"
export type QueueSortMode = "priority" | "newest" | "oldest"

export type QueueEntryBase = {
  kind: "listing" | "user" | "story"
  priority: ModerationPriority
  item: { status: string; created_at: string }
  /** Lower-cased text the moderator can search in. */
  searchText: string
}

export type QueueOptions = {
  kind: QueueKindFilter
  priority: QueuePriorityFilter
  age: QueueAgeFilter
  sort: QueueSortMode
  q: string
  overdueCutoffMs: number
  page: number
  pageSize: number
}

export type QueuePage<T> = {
  items: T[]
  total: number
  page: number
  pageCount: number
  firstIndex: number
}

/**
 * Filters the WHOLE queue first, then sorts it, then cuts one page.
 * Doing it in this order is what lets "oldest first" reach the oldest report.
 */
export function buildModerationQueue<T extends QueueEntryBase>(entries: T[], options: QueueOptions): QueuePage<T> {
  const q = options.q.trim().toLocaleLowerCase("ka-GE")
  const filtered = entries.filter((entry) => {
    if (options.kind !== "all" && entry.kind !== options.kind) return false
    if (options.priority === "high" && entry.priority !== "high") return false
    if (options.age === "overdue") {
      if (!["open", "reviewing"].includes(entry.item.status)) return false
      if (new Date(entry.item.created_at).getTime() > options.overdueCutoffMs) return false
    }
    if (q && !entry.searchText.includes(q)) return false
    return true
  })

  filtered.sort((left, right) => {
    const leftTime = new Date(left.item.created_at).getTime()
    const rightTime = new Date(right.item.created_at).getTime()
    if (options.sort === "newest") return rightTime - leftTime
    if (options.sort === "oldest") return leftTime - rightTime
    const priorityDelta = reportPriorityScore(right.priority) - reportPriorityScore(left.priority)
    if (priorityDelta !== 0) return priorityDelta
    return rightTime - leftTime
  })

  const pageSize = Math.max(1, options.pageSize)
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const page = Math.min(Math.max(1, Math.floor(options.page) || 1), pageCount)
  const firstIndex = (page - 1) * pageSize
  return {
    items: filtered.slice(firstIndex, firstIndex + pageSize),
    total: filtered.length,
    page,
    pageCount,
    firstIndex,
  }
}

export function moderationSearchText(fields: Array<string | null | undefined>) {
  return fields.filter(Boolean).join(" ").toLocaleLowerCase("ka-GE")
}
