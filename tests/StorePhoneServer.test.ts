import { readdirSync, readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ maybeSingle: vi.fn() }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) }) }) }))
import { hasStorePhone, readOwnStorePhone } from "@/lib/store-phone-server"

beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test") })
afterEach(() => { vi.unstubAllEnvs() })

describe("Seller phone access", () => {
  it("tells public pages only whether a number exists", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { store_phone: "+995 555 12 34 56" }, error: null })
    expect(await hasStorePhone("seller")).toBe(true)
    mocks.maybeSingle.mockResolvedValue({ data: { store_phone: " " }, error: null })
    expect(await hasStorePhone("seller")).toBe(false)
  })
  it("reports a failed read instead of pretending that no number exists", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { message: "timeout" } })
    await expect(readOwnStorePhone("seller")).rejects.toThrow("STORE_PHONE_READ_FAILED")
    await expect(hasStorePhone("seller")).rejects.toThrow("STORE_PHONE_READ_FAILED")
  })
  it("no other code selects the column from profiles", () => {
    const allowed = new Set(["lib/store-phone-server.ts", "app/api/seller-phone/route.ts"])
    const offenders = ["app", "lib", "components"]
      .flatMap((root) => readdirSync(root, { recursive: true, encoding: "utf8" }).map((file) => `${root}/${file}`.replaceAll("\\", "/")))
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) => !allowed.has(file) && !file.includes(".test."))
      .filter((file) => /(select\(|Select =)\s*\n?\s*"[^"]*\bstore_phone\b/.test(readFileSync(file, "utf8")))
    expect(offenders).toEqual([])
  })
})
