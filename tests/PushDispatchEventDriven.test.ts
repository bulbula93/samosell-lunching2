import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

describe("push dispatch event-driven fallback", () => {
  const migration = readFileSync(
    join(process.cwd(), "supabase", "migrations", "20261130090000_push_dispatch_event_driven_fallback.sql"),
    "utf8",
  )

  it("keeps the cron only as a 30-minute safety net", () => {
    expect(migration).toContain("samosell-push-dispatch")
    expect(migration).toContain("cron.alter_job")
    expect(migration).toContain("'*/30 * * * *'")
    expect(migration).not.toContain("'*/5 * * * *'")
  })

  it("still dispatches through the guarded request function", () => {
    expect(migration).toContain("select public.request_push_dispatch();")
  })
})
