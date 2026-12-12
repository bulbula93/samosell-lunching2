import { describe, expect, it } from "vitest"
import { loadReportQueue } from "@/lib/moderation-queue"

type Source = "listing" | "user" | "story"
type Client = Parameters<typeof loadReportQueue>[0]
type Options = Parameters<typeof loadReportQueue>[1]
const base: Options = {kind:"all", priority:"all", status:"all", sort:"priority", q:"", overdueBefore:null, cursor:""}
const many = Array.from({ length: 61 }, (_, day) => ({
  id: `spam-${day}`, reason:"spam", status:"open",
  created_at: new Date(Date.UTC(2026, 0, day + 1)).toISOString(),
}))

function database(data: Partial<Record<Source, typeof many>>) {
  return {
    from(table: string) {
      let rows = [...(data[table.split("_")[1] as Source] ?? [])]
      const query = {
        select() { return query },
        in(key: keyof typeof many[number], values: string[]) {
          rows = rows.filter(r => values.includes(r[key]))
          return query
        },
        not(key: keyof typeof many[number], op: string, values: string) {
          rows = rows.filter(r => !values.slice(1,-1).split(",").includes(r[key]))
          return query
        },
        lte(key: "created_at", value: string) {
          rows = rows.filter(r => r[key] <= value)
          return query
        },
        or(filter: string) {
          expect(filter).toContain('listing_title.ilike."%spam-3%"')
          rows = rows.filter(r => r.id.includes("spam-3"))
          return query
        },
        order(key: string, options: {ascending: boolean}) {
          if (key === "created_at") rows.sort((a,b) => a.created_at.localeCompare(b.created_at) * (options.ascending ? 1 : -1))
          return query
        },
        range(first: number, last: number) {
          expect(last - first).toBeLessThan(30)
          return { data:rows.slice(first,last+1), count:rows.length }
        },
        then(resolve: (result: unknown) => void) { resolve({count:rows.length,data:null}) },
      }
      return query
    },
  } as unknown as Client
}

describe("moderation queue paging", () => {
  it("finds the oldest of 61 reports and pages forward and back", async () => {
    const db = database({listing:many})
    const first = await loadReportQueue(db,{...base,sort:"oldest"})
    expect(first.entries[0].item.id).toBe("spam-0")
    expect(first.total).toBe(61)
    const second = await loadReportQueue(db,{...base,sort:"oldest",cursor:first.next!})
    const third = await loadReportQueue(db,{...base,sort:"oldest",cursor:second.next!})
    expect(third.next).toBeNull()
    expect([first,second,third].flatMap(p => p.entries.map(e => e.item.id))).toEqual(many.map(r => r.id))
    expect((await loadReportQueue(db,{...base,sort:"oldest",cursor:third.previous!})).entries).toEqual(second.entries)
  })

  it("merges priority streams without duplicates across page boundaries", async () => {
    const db = database({listing:many, user:many.map(r => ({...r, id:"user-"+r.id})), story:[{...many[0],id:"high",reason:"nudity"}]})
    const seen:string[] = []
    let cursor = ""
    do {
      const page = await loadReportQueue(db,{...base,cursor})
      seen.push(...page.entries.map(e => e.item.id))
      cursor = page.next ?? ""
    } while (cursor && seen.length <= 123)
    expect(seen[0]).toBe("high")
    expect(new Set(seen).size).toBe(123)
    expect(seen).toHaveLength(123)
  })

  it("filters before paging, including results beyond an old scan limit", async () => {
    const db = database({listing:many})
    const page = await loadReportQueue(db,{...base,kind:"listing",sort:"newest",q:"spam-3"})
    expect(page.entries.map(e => e.item.id)).toEqual(many.filter(r => r.id.includes("spam-3")).reverse().map(r => r.id))
  })

  it("keeps kind and overdue filters and ignores malformed offsets", async () => {
    const db = database({listing:[...many,{...many[0],status:"resolved"}],user:many})
    const page = await loadReportQueue(db,{...base,kind:"listing",overdueBefore:many[1].created_at,cursor:"-1"})
    expect(page.entries.map(e => e.item.id)).toEqual(["spam-1","spam-0"])
  })
})
