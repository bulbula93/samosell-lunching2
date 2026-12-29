import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/20261229090000_revoke_browser_table_maintenance_grants.sql"),
  "utf8",
)

const statements = migration
  .split("\n")
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n")
  .toLowerCase()

describe("browser roles have no table-maintenance privileges", () => {
  it("revokes truncate, references and trigger on every public table from anon and authenticated", () => {
    expect(statements).toMatch(
      /revoke truncate, references, trigger\s+on all tables in schema public\s+from anon, authenticated;/,
    )
  })

  it("keeps new tables from getting them back by default", () => {
    expect(statements).toMatch(
      /alter default privileges in schema public\s+revoke truncate, references, trigger on tables\s+from anon, authenticated;/,
    )
  })

  it("does not touch the read and write grants that row-level security relies on", () => {
    expect(statements).not.toMatch(/\b(select|insert|update|delete)\b/)
    expect(statements).not.toMatch(/\bgrant\b/)
    expect(statements).not.toContain("service_role")
  })
})
