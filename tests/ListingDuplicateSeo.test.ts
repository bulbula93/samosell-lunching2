// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { makeListing } from "@/tests/fixtures"

const state = vi.hoisted(() => ({
  canonicals: {} as Record<string, string>,
  live: {} as Record<string, unknown>,
  cached: vi.fn(),
  client: vi.fn(),
}))

vi.mock("next/cache", () => ({ unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>) => fn }))
vi.mock("@/lib/listing-duplicates-server", () => ({ getDuplicateListingCanonicals: async () => state.canonicals }))
vi.mock("@/lib/public-marketplace-cache", () => ({ getCachedPublicRows: state.cached }))
vi.mock("@/lib/supabase/server", () => ({ createClient: state.client }))
vi.mock("@/lib/catalog-landing-server", () => ({ getIndexableLandingPaths: async () => [] }))
vi.mock("@/lib/supabase/public-server", () => ({
  createPublicServerClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query, eq: () => query, order: () => query, limit: () => query,
        abortSignal: async () => table === "listings"
          ? { data: [{ slug: "zara", updated_at: "2026-08-22T10:02:09Z" }, { slug: "zara-2", updated_at: "2026-08-22T10:56:40Z" }], error: null }
          : { data: [], error: null },
      }
      return query
    },
  }),
}))

import sitemap from "@/app/sitemap"
import { generateListingMetadata } from "@/lib/listing-page"

beforeEach(() => {
  state.canonicals = { "zara-2": "zara" }
  state.cached.mockImplementation(async () => ({ data: { ...state.live }, error: null }))
  state.client.mockImplementation(async () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
    from: () => { const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: state.live, error: null }) }; return query },
  }))
})

describe("reposted listings and search engines", () => {
  it("leaves the repost out of the sitemap and keeps the original", async () => {
    const urls = (await sitemap()).map((row) => row.url)
    expect(urls).toContain("https://samosell.ge/listing/zara")
    expect(urls).not.toContain("https://samosell.ge/listing/zara-2")
  })

  it("lists both when no repost is known", async () => {
    state.canonicals = {}
    const urls = (await sitemap()).map((row) => row.url)
    expect(urls).toContain("https://samosell.ge/listing/zara-2")
  })

  it("names the original as the repost's canonical page", async () => {
    state.live = makeListing({ slug: "zara-2", status: "active" })
    const metadata = await generateListingMetadata("zara-2")
    expect(metadata?.alternates?.canonical).toBe("https://samosell.ge/listing/zara")
  })

  it("keeps a listing's own canonical otherwise", async () => {
    state.live = makeListing({ slug: "zara", status: "active" })
    expect((await generateListingMetadata("zara"))?.alternates?.canonical).toBe("https://samosell.ge/listing/zara")
    state.canonicals = {}
    state.live = makeListing({ slug: "constructor", status: "active" })
    expect((await generateListingMetadata("constructor"))?.alternates?.canonical).toBe("https://samosell.ge/listing/constructor")
  })
})
