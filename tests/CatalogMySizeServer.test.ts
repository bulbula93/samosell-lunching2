// @vitest-environment node
import { createClient } from "@supabase/supabase-js"
import { beforeEach, expect, it, vi } from "vitest"
import CatalogView from "@/app/catalog/catalog-view"

const session = vi.hoisted(() => ({ user: null as { id: string } | null, client: {} }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => session.client }))
vi.mock("@/lib/browser-consent-server", () => ({ serverAllowsAnalytics: async () => false }))
vi.mock("@/lib/catalog-filter-options", () => ({
  getCachedCatalogFilterOptions: async () => ({ sizes: [], brands: [], colors: [], cities: [] }),
}))
vi.mock("@/lib/catalog-landing-server", () => ({ getLandingSeoContext: async () => undefined }))

const requests: URL[] = []
beforeEach(() => {
  requests.length = 0
  session.user = null
  const client = createClient("https://fixture.invalid", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input) => {
        const url = new URL(String(input))
        requests.push(url)
        const sizes = url.searchParams.get("user_id") === "eq.first" ? ["clothing:M", "clothing:S", "shoes:42"] : ["clothing:L"]
        const data = url.pathname.endsWith("/user_size_preferences") ? [{ sizes }] : []
        return Response.json(data)
      },
    },
  })
  session.client = { ...client, from: client.from.bind(client), auth: { getUser: async () => ({ data: { user: session.user } }) } }
})

const params = { category: "women", size: "mine", q: "dress", brand: "Zara" }

it("resolves the same link per account and never fetches unrelated fallback listings", async () => {
  for (const [id, expected] of [["first", "in.(S,M)"], ["second", "in.(L)"]]) {
    session.user = { id }
    requests.length = 0
    await CatalogView({ params })
    const prefs = requests.filter(url => url.pathname.endsWith("/user_size_preferences"))
    expect(prefs).toHaveLength(1)
    expect(prefs[0].searchParams.get("user_id")).toBe("eq." + id)
    const listings = requests.filter(url => url.pathname.endsWith("/listings_catalog"))
    expect(listings).toHaveLength(1)
    expect(listings[0].searchParams.get("size_label")).toBe(expected)
    expect(listings[0].searchParams.get("brand_name")).toBe("eq.Zara")
    expect(listings[0].searchParams.getAll("or").join()).toContain("dress")
  }
})

it("does not read guest preferences or silently serve all listings for a shared shortcut", async () => {
  await CatalogView({ params })
  expect(requests).toEqual([])
})

it("leaves manual size filtering intact", async () => {
  session.user = { id: "first" }
  await CatalogView({ params: { category: "women", size: "XL" } })
  const listings = requests.find(url => url.pathname.endsWith("/listings_catalog"))
  expect(listings?.searchParams.get("size_label")).toBe("eq.XL")
})
