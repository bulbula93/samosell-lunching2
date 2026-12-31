// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

const seller = "d3013bc2-3f15-4515-8deb-cd391f527e17"
const base = `https://x.supabase.co/storage/v1/object/public/listing-images/${seller}`
const rows = [
  { id: "a", slug: "zara", seller_id: seller, title: "zara", price: "800", size_id: null, category_id: 1, created_at: "2026-08-22T10:02:09Z" },
  { id: "b", slug: "zara-2", seller_id: seller, title: "zara", price: "800", size_id: null, category_id: 1, created_at: "2026-08-22T10:55:50Z" },
]

vi.mock("server-only", () => ({}))
const cacheOptions = vi.hoisted(() => [] as unknown[])
const afterCalls = vi.hoisted(() => [] as Array<() => unknown>)
vi.mock("next/server", () => ({ after: (task: () => unknown) => { afterCalls.push(task) } }))
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, _key: unknown, options: unknown) => { cacheOptions.push(options); return fn },
}))
vi.mock("@/lib/supabase/query-timeout", async (original) => {
  const actual = await original<typeof import("@/lib/supabase/query-timeout")>()
  return { ...actual, withQueryTimeout: (query: Parameters<typeof actual.withQueryTimeout>[0]) => actual.withQueryTimeout(query, 50) }
})
vi.mock("@/lib/supabase/public-server", () => ({
  createPublicServerClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query, eq: () => query, in: () => query, order: () => query, limit: () => query,
        abortSignal: async () => table === "listings"
          ? { data: rows, error: null }
          : { data: [{ listing_id: "a", image_url: `${base}/a/1.jpg` }, { listing_id: "b", image_url: `${base}/b/2.jpg` }], error: null },
      }
      return query
    },
  }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  // A storage request that never answers.
  createAdminClient: () => ({ storage: { from: () => ({ list: () => new Promise(() => {}) }) } }),
}))

beforeEach(() => {
  // A fresh module is a fresh function instance, with no remembered result.
  vi.resetModules()
  vi.restoreAllMocks()
  afterCalls.length = 0
})

describe("duplicate canonicals under a stalled storage request", () => {
  it("gives up after the deadline and keeps every page's own canonical", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { getDuplicateListingCanonicals } = await import("@/lib/listing-duplicates-server")
    await expect(getDuplicateListingCanonicals()).resolves.toEqual({})
    expect(warn).toHaveBeenCalledWith("listing_duplicate_canonicals_unavailable", expect.any(String))
  })

  it("lets a listing page stop waiting long before the lookup's own deadline", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { getDuplicateListingCanonicals } = await import("@/lib/listing-duplicates-server")
    const started = Date.now()
    await expect(getDuplicateListingCanonicals({ waitMs: 10 })).resolves.toEqual({})
    expect(Date.now() - started).toBeLessThan(45)
    expect(warn).toHaveBeenCalledWith("listing_duplicate_canonicals_slow", 10)
    // The unfinished lookup is handed to the request's background work.
    expect(afterCalls).toHaveLength(1)
    await expect(afterCalls[0]()).resolves.toEqual({})
  })

  it("serves the remembered result without a new lookup for a few minutes", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const { getDuplicateListingCanonicals } = await import("@/lib/listing-duplicates-server")
    await getDuplicateListingCanonicals()
    afterCalls.length = 0
    await expect(getDuplicateListingCanonicals({ waitMs: 10 })).resolves.toEqual({})
    expect(afterCalls).toHaveLength(0)
  })

  it("refreshes on a timer only, so a listing change never forces a blocking recompute", () => {
    // The canonical map hourly; each folder's photo hashes for a week.
    expect(cacheOptions).toEqual(expect.arrayContaining([{ revalidate: 3600 }, { revalidate: 604800 }]))
    expect(cacheOptions.every((options) => !(options as { tags?: unknown }).tags)).toBe(true)
  })
})
