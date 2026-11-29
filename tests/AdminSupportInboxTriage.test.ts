import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const root = process.cwd()
const migration = readFileSync(
  join(root, "supabase/migrations/20261130100000_admin_support_inbox_triage.sql"),
  "utf8",
)
const page = readFileSync(join(root, "app/admin/support/chats/page.tsx"), "utf8")

describe("admin support inbox triage", () => {
  it("is a read-only, admin-checked, invoker-rights RPC", () => {
    expect(migration).toContain("security invoker")
    expect(migration).toContain("set search_path = ''")
    expect(migration).toContain("p.is_admin")
    expect(migration).toContain("not p.is_suspended")
    expect(migration).toContain("revoke all on function public.admin_support_inbox(text, text, integer, integer) from public, anon")
    expect(migration).not.toMatch(/\b(insert|update|delete)\s+(into\s+)?public\./i)
  })

  it("separates greeting-only threads from real customer conversations", () => {
    expect(migration).toContain("customer_has_written")
    expect(migration).toContain("when 'conversations' then b.customer_has_written")
    expect(migration).toContain("when 'greetings' then not b.customer_has_written")
    expect(page).toContain('"ავტომატური მისალმებები"')
    expect(page).toContain(': "conversations"')
  })

  it("puts unread threads first and paginates in the database", () => {
    expect(migration).toContain("order by (unread_count > 0) desc, sort_at desc, id desc")
    expect(migration).toContain("offset (v_page - 1) * v_size")
    expect(migration).toContain("least(greatest(coalesce(p_page_size, 30), 1), 100)")
  })

  it("escapes LIKE wildcards in search input", () => {
    expect(migration).toContain("replace(replace(replace(v_query, '\\', '\\\\'), '%', '\\%'), '_', '\\_')")
  })

  it("no longer loads all support threads into the server for filtering", () => {
    expect(page).not.toContain(".limit(250)")
    expect(page).not.toContain('.from("chat_threads")')
    expect(page).toContain('rpc("admin_support_inbox"')
  })
})
