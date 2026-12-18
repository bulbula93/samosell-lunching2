// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest"
import { saveSizePreferencesAction } from "@/app/dashboard/profile/size-actions"

const db = vi.hoisted(() => ({
  upsert: vi.fn().mockResolvedValue({ error: null }),
  remove: vi.fn().mockResolvedValue({ error: null }),
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    from: () => ({ upsert: db.upsert, delete: () => ({ eq: db.remove }) }),
  }),
}))

beforeEach(() => { vi.clearAllMocks() })

it("keeps both shoe IDs and a legacy size, removing only exact duplicates", async () => {
  const result = await saveSizePreferencesAction(["kids_shoes:35", "shoes:35", "clothing:4XL", "shoes:35"])
  expect(result.ok).toBe(true)
  expect(db.upsert).toHaveBeenCalledWith(expect.objectContaining({
    user_id: "owner", sizes: ["kids_shoes:35", "shoes:35", "clothing:4XL"],
  }))
  expect(db.remove).not.toHaveBeenCalled()
})

it("refuses malformed or oversized requests instead of clearing or partially overwriting existing sizes", async () => {
  for (const invalid of [null, "shoes:35", ["bad", "shoes:35"], Array.from({ length: 21 }, (_, i) => "kids:" + (i + 56))]) {
    const result = await saveSizePreferencesAction(invalid as string[])
    expect(result.ok).toBe(false)
  }
  expect(db.upsert).not.toHaveBeenCalled()
  expect(db.remove).not.toHaveBeenCalled()
})

it("still allows the owner to deliberately clear their sizes", async () => {
  const result = await saveSizePreferencesAction([])
  expect(result.ok).toBe(true)
  expect(db.remove).toHaveBeenCalledWith("user_id", "owner")
  expect(db.upsert).not.toHaveBeenCalled()
})
