// @vitest-environment node
import { describe, expect, it, vi } from "vitest"

const seller = "d3013bc2-3f15-4515-8deb-cd391f527e17"
const base = `https://x.supabase.co/storage/v1/object/public/listing-images/${seller}`

const state = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  depth: 0,
  list: null as unknown as ReturnType<typeof vi.fn>,
}))

vi.mock("server-only", () => ({}))
vi.mock("next/server", () => ({ after: () => {} }))
// Behaves like Next's unstable_cache in the way that matters here: it reads
// and writes a shared store, but skips the read when called inside another
// unstable_cache callback (Next 16 bypasses nested cache reads).
vi.mock("next/cache", () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>, keys: string[]) =>
    async (...args: unknown[]) => {
      const key = JSON.stringify([keys, args])
      if (state.depth === 0 && state.store.has(key)) return state.store.get(key)
      state.depth += 1
      try {
        const value = await fn(...args)
        state.store.set(key, value)
        return value
      } finally {
        state.depth -= 1
      }
    },
}))
vi.mock("@/lib/supabase/public-server", () => ({
  createPublicServerClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query, eq: () => query, in: () => query, order: () => query, limit: () => query,
        abortSignal: async () => table === "listings"
          ? { data: [
              { id: "a", slug: "zara", seller_id: seller, title: "zara", price: "800", size_id: null, category_id: 1, created_at: "2026-08-22T10:02:09Z" },
              { id: "b", slug: "zara-2", seller_id: seller, title: "zara", price: "800", size_id: null, category_id: 1, created_at: "2026-08-22T10:55:50Z" },
            ], error: null }
          : { data: [{ listing_id: "a", image_url: `${base}/a/1.jpg` }, { listing_id: "b", image_url: `${base}/b/2.jpg` }], error: null },
      }
      return query
    },
  }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ list: state.list }) } }),
}))

describe("photo hashes across refreshes", () => {
  it("lists each Storage folder once, even when the canonical inputs are read again", async () => {
    state.list = vi.fn(async (path: string) => ({
      data: [{ name: path.endsWith("/a") ? "1.jpg" : "2.jpg", metadata: { eTag: "same-photo" } }],
      error: null,
    }))

    const first = await import("@/lib/listing-duplicates-server")
    expect(await first.getDuplicateListingCanonicals()).toEqual({ "zara-2": "zara" })
    expect(state.list).toHaveBeenCalledTimes(2)

    // Expire every cache but the weekly photo hashes, then refresh in a new function instance.
    for (const key of [...state.store.keys()]) if (!key.includes("listing-photo-hashes")) state.store.delete(key)
    vi.resetModules()
    const second = await import("@/lib/listing-duplicates-server")
    expect(await second.getDuplicateListingCanonicals()).toEqual({ "zara-2": "zara" })
    expect(state.list).toHaveBeenCalledTimes(2)
  })
})
