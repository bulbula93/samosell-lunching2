import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { PAGE_SIZE } from "@/lib/catalog-page"

function read(path: string) {
  return readFileSync(join(process.cwd(), path), "utf8")
}

const migration = read("supabase/migrations/20261230080000_search_analytics_page_size.sql")
const catalogPage = read("app/catalog/catalog-view.tsx")

describe("search analytics positions follow the catalog page size", () => {
  it("sends the page size shown with every search impression", () => {
    expect(catalogPage).toContain("p_page_size: PAGE_SIZE,")
  })

  it("stores the page size per impression and keeps 24 for impressions before PR #300", () => {
    expect(migration).toContain("add column if not exists page_size smallint")
    expect(migration).toContain("timestamptz '2026-12-29 07:55:33+00' then 24 else 30")
    expect(migration).toContain(`least(greatest(coalesce(p_page_size, ${PAGE_SIZE}), 1), 100)`)
  })

  it("computes absolute positions from the stored page size, not a fixed 24", () => {
    expect(migration).toContain("* coalesce(v_page_size, 30)) + v_local_position")
    expect(migration).toContain("(((s.page - 1) * s.page_size) + ordinality)")
    expect(migration).toContain("where p.position <= v_first_page_size")
    const code = migration
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n")
    expect(code).not.toMatch(/\*\s*24\b/)
    expect(code).not.toMatch(/position <= 24\b/)
  })

  it("replaces the 7-argument impression RPC so PostgREST has one candidate", () => {
    expect(migration).toContain(
      "drop function if exists public.record_search_impression(uuid, text, jsonb, text, integer, integer, uuid[]);",
    )
    expect(migration).toContain(
      "grant execute on function public.record_search_impression(uuid, text, jsonb, text, integer, integer, uuid[], integer) to anon, authenticated;",
    )
  })

  it("corrects interactions already stored with the old offset", () => {
    expect(migration).toContain("update public.search_interactions i")
    expect(migration).toContain("set position = ((s.page - 1) * s.page_size) + array_position(s.shown_listing_ids, i.listing_id)")
  })
})
