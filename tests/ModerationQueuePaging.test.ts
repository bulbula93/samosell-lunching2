import { describe, expect, it } from "vitest"
import { buildModerationQueue, moderationSearchText, type QueueEntryBase } from "@/lib/moderation-queue"

type Entry = QueueEntryBase & { id: string }

function entry(id: string, kind: Entry["kind"], createdAt: string, opts: Partial<Entry> = {}): Entry {
  return {
    id,
    kind,
    priority: opts.priority ?? "normal",
    item: { status: opts.item?.status ?? "open", created_at: createdAt },
    searchText: opts.searchText ?? moderationSearchText([id]),
  }
}

const base = {
  kind: "all" as const,
  priority: "all" as const,
  age: "all" as const,
  sort: "priority" as const,
  q: "",
  overdueCutoffMs: Date.parse("2026-12-10T00:00:00Z"),
  page: 1,
  pageSize: 30,
}

// 61 reports of one kind, one per day: the oldest is day 0.
const many = Array.from({ length: 61 }, (_, day) =>
  entry(`spam-${day}`, "listing", new Date(Date.parse("2026-10-01T00:00:00Z") + day * 86_400_000).toISOString()),
)

describe("moderation queue paging", () => {
  it("'oldest first' reaches the oldest of 61 same-kind reports", () => {
    const page = buildModerationQueue(many, { ...base, sort: "oldest" })
    expect(page.items[0].id).toBe("spam-0")
    expect(page.total).toBe(61)
    expect(page.pageCount).toBe(3)
  })

  it("pages through the whole sorted queue without gaps or repeats", () => {
    const seen = [1, 2, 3].flatMap((page) => buildModerationQueue(many, { ...base, sort: "newest", page }).items.map((e) => e.id))
    expect(seen).toHaveLength(61)
    expect(new Set(seen).size).toBe(61)
    expect(seen[0]).toBe("spam-60")
    expect(seen.at(-1)).toBe("spam-0")
  })

  it("filters before paging, so a search finds a report beyond the first page", () => {
    const page = buildModerationQueue(many, { ...base, sort: "newest", q: "SPAM-3" })
    expect(page.items.map((e) => e.id)).toEqual(["spam-39", "spam-38", "spam-37", "spam-36", "spam-35", "spam-34", "spam-33", "spam-32", "spam-31", "spam-30", "spam-3"])
  })

  it("puts high risk first in priority mode and keeps kind / overdue filters", () => {
    const mixed = [
      entry("new-normal", "user", "2026-12-11T00:00:00Z"),
      entry("old-high", "story", "2026-12-01T00:00:00Z", { priority: "high" }),
      entry("old-resolved", "listing", "2026-12-01T00:00:00Z", { item: { status: "resolved", created_at: "2026-12-01T00:00:00Z" } }),
    ]
    expect(buildModerationQueue(mixed, base).items.map((e) => e.id)).toEqual(["old-high", "new-normal", "old-resolved"])
    expect(buildModerationQueue(mixed, { ...base, kind: "user" }).items.map((e) => e.id)).toEqual(["new-normal"])
    expect(buildModerationQueue(mixed, { ...base, age: "overdue" }).items.map((e) => e.id)).toEqual(["old-high"])
  })

  it("clamps an out-of-range page to the last page", () => {
    const page = buildModerationQueue(many, { ...base, page: 99 })
    expect(page.page).toBe(3)
    expect(page.items).toHaveLength(1)
  })
})
