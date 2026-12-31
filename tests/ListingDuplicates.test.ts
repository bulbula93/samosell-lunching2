import { describe, expect, it, vi } from "vitest"
import {
  duplicateCandidateGroups,
  findOwnDuplicateListing,
  listingDuplicateKey,
  normalizeListingTitle,
  resolveDuplicateCanonicals,
  type CanonicalCandidate,
} from "@/lib/listing-duplicates"

vi.mock("server-only", () => ({}))

const seller = "d3013bc2-3f15-4515-8deb-cd391f527e17"
const size = "5548f671-2fef-4ce7-b4c9-ceed7cea5a9d"

function row(id: string, slug: string, createdAt: string, overrides: Partial<CanonicalCandidate> = {}): CanonicalCandidate {
  return {
    id, slug, seller_id: seller, title: "zara-ს ტყავის ქურთუკი", price: "800.00",
    size_id: size, category_id: 1, created_at: createdAt, ...overrides,
  }
}

describe("duplicate keys", () => {
  it("ignores case, punctuation, spacing and price formatting", () => {
    expect(normalizeListingTitle("  Zara-ს   ტყავის ქურთუკი! ")).toBe("zara ს ტყავის ქურთუკი")
    expect(listingDuplicateKey(row("a", "zara", "2026-08-22T10:02:09Z")))
      .toBe(listingDuplicateKey(row("b", "zara-2", "2026-08-22T10:55:50Z", { title: "ZARA-ს ტყავის  ქურთუკი", price: 800 })))
  })

  it("separates a different size, price, category or seller", () => {
    const base = listingDuplicateKey(row("a", "zara", "2026-08-22T10:02:09Z"))
    for (const change of [{ size_id: null }, { price: "750" }, { category_id: 2 }, { seller_id: "other" }]) {
      expect(listingDuplicateKey(row("b", "b", "2026-08-22T10:55:50Z", change))).not.toBe(base)
    }
  })

  it("refuses rows that lack the fields to compare", () => {
    expect(listingDuplicateKey(row("a", "a", "2026", { title: " !! " }))).toBeNull()
    expect(listingDuplicateKey(row("a", "a", "2026", { price: null }))).toBeNull()
    expect(listingDuplicateKey(row("a", "a", "2026", { seller_id: null }))).toBeNull()
  })
})

function fakeClient(result: { data: unknown; error: unknown } | Error) {
  const calls: Array<[string, ...unknown[]]> = []
  const builder: Record<string, unknown> = {}
  for (const method of ["select", "eq", "is", "in", "neq", "order"]) {
    builder[method] = (...args: unknown[]) => { calls.push([method, ...args]); return builder }
  }
  builder.limit = (count: number) => {
    calls.push(["limit", count])
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result)
  }
  return { client: { from: (table: string) => { calls.push(["from", table]); return builder } }, calls }
}

const lookup = {
  sellerId: seller, excludeListingId: "new-id", title: "Zara-ს ტყავის ქურთუკი", price: "800", sizeId: size, categoryId: 1,
}

describe("findOwnDuplicateListing", () => {
  it("returns the seller's own matching listing and scopes the query to that seller", async () => {
    const { client, calls } = fakeClient({ data: [
      { id: "x", slug: "zara-palto", title: "zara-ს პალტო", price: "800.00", size_id: size, category_id: 1, status: "active" },
      { id: "a", slug: "zara", title: "zara-ს ტყავის ქურთუკი", price: "800.00", size_id: size, category_id: 1, status: "active" },
    ], error: null })
    expect(await findOwnDuplicateListing(client, lookup)).toEqual({ id: "a", slug: "zara", title: "zara-ს ტყავის ქურთუკი", status: "active" })
    expect(calls).toContainEqual(["eq", "seller_id", seller])
    expect(calls).toContainEqual(["eq", "size_id", size])
    expect(calls).toContainEqual(["neq", "id", "new-id"])
    expect(calls).toContainEqual(["in", "status", ["active", "draft", "reserved"]])
  })

  it("matches a missing size only against listings without a size", async () => {
    const { client, calls } = fakeClient({ data: [], error: null })
    expect(await findOwnDuplicateListing(client, { ...lookup, sizeId: null })).toBeNull()
    expect(calls).toContainEqual(["is", "size_id", null])
  })

  it("fails open on a query error or a thrown transport error", async () => {
    expect(await findOwnDuplicateListing(fakeClient({ data: null, error: new Error("down") }).client, lookup)).toBeNull()
    expect(await findOwnDuplicateListing(fakeClient(new Error("network")).client, lookup)).toBeNull()
  })
})

describe("canonical pages for reposted listings", () => {
  it("points the newer repost at the older listing when they share a photo", () => {
    const groups = duplicateCandidateGroups([
      row("b", "zara-2", "2026-08-22T10:55:50Z"),
      row("a", "zara", "2026-08-22T10:02:09Z"),
      row("c", "meller-lab", "2026-08-22T11:11:42Z", { title: "MELLER LAB", price: "250" }),
    ])
    expect(groups.map((group) => group.map((item) => item.slug))).toEqual([["zara", "zara-2"]])
    const hashes = new Map([["a", new Set(["e97c", "0017", "a352"])], ["b", new Set(["0017", "e97c"])]])
    expect(Object.fromEntries(resolveDuplicateCanonicals(groups, hashes))).toEqual({ "zara-2": "zara" })
  })

  it("keeps listings that only share a title and price but not a photo", () => {
    const groups = duplicateCandidateGroups([
      row("a", "zeda-1", "2026-12-18T21:00:00Z", { title: "ზედა", price: "15" }),
      row("b", "zeda-2", "2026-12-18T21:02:00Z", { title: "ზედა", price: "15" }),
    ])
    const hashes = new Map([["a", new Set(["one"])], ["b", new Set(["two"])]])
    expect(resolveDuplicateCanonicals(groups, hashes).size).toBe(0)
    expect(resolveDuplicateCanonicals(groups, new Map()).size).toBe(0)
  })

  it("points every later repost at the first listing, not at another repost", () => {
    const groups = duplicateCandidateGroups([
      row("a", "first", "2026-11-01T00:00:00Z"),
      row("b", "second", "2026-11-02T00:00:00Z"),
      row("c", "third", "2026-11-03T00:00:00Z"),
    ])
    const same = new Set(["photo"])
    const hashes = new Map([["a", same], ["b", same], ["c", same]])
    expect(Object.fromEntries(resolveDuplicateCanonicals(groups, hashes))).toEqual({ second: "first", third: "first" })
  })
})

describe("readListingPhotoHashes", () => {
  it("reads storage eTags per listing folder and skips failed folders", async () => {
    const { readListingPhotoHashes, storageFolderReader } = await import("@/lib/listing-duplicates-server")
    const list = vi.fn(async (path: string) => path.endsWith("/a")
      ? { data: [{ name: "1.jpg", metadata: { eTag: "\"e97c\"" } }, { name: "2.jpg", metadata: null }], error: null }
      : { data: null, error: new Error("denied") })
    const shown = new Map([["a", new Set(["1.jpg", "2.jpg"])], ["b", new Set(["3.jpg"])], ["c", new Set(["4.jpg"])]])
    const hashes = await readListingPhotoHashes([
      { id: "a", seller_id: seller }, { id: "b", seller_id: seller }, { id: "c", seller_id: null },
    ], shown, storageFolderReader({ storage: { from: () => ({ list }) } }))
    expect(list).toHaveBeenCalledWith(`${seller}/a`, { limit: 100 })
    expect(list).toHaveBeenCalledTimes(2)
    expect([...hashes]).toEqual([["a", new Set(["\"e97c\""])]])
  })
})

describe("current photos only", () => {
  it("ignores files left in a listing folder that the listing no longer shows", async () => {
    const { readListingPhotoHashes, currentPhotoFileNames, storageFolderReader } = await import("@/lib/listing-duplicates-server")
    const base = `https://x.supabase.co/storage/v1/object/public/listing-images/${seller}`
    const shown = currentPhotoFileNames([
      { listing_id: "a", image_url: `${base}/a/kept.jpg` },
      { listing_id: "a", image_url: `${base}/other/foreign.jpg` },
      { listing_id: "b", image_url: "https://elsewhere.example/b.jpg" },
    ])
    expect([...shown]).toEqual([["a", new Set(["kept.jpg"])]])
    const list = vi.fn(async () => ({
      data: [{ name: "kept.jpg", metadata: { eTag: "kept" } }, { name: "abandoned.jpg", metadata: { eTag: "old" } }],
      error: null,
    }))
    const hashes = await readListingPhotoHashes([
      { id: "a", seller_id: seller }, { id: "b", seller_id: seller },
    ], shown, storageFolderReader({ storage: { from: () => ({ list }) } }))
    expect([...hashes]).toEqual([["a", new Set(["kept"])]])
    expect(list).toHaveBeenCalledTimes(1)
  })
})

describe("folder reader", () => {
  it("throws on a failed folder so a failure is never cached as no photos", async () => {
    const { storageFolderReader } = await import("@/lib/listing-duplicates-server")
    const read = storageFolderReader({ storage: { from: () => ({ list: async () => ({ data: null, error: new Error("slow") }) }) } })
    await expect(read(seller, "a", ["1.jpg"])).rejects.toThrow("listing_photo_folder_unavailable")
  })

  it("asks for a folder with its file names sorted, so the cache key is stable", async () => {
    const { readListingPhotoHashes } = await import("@/lib/listing-duplicates-server")
    const readFolder = vi.fn(async () => ["x"])
    await readListingPhotoHashes([{ id: "a", seller_id: seller }], new Map([["a", new Set(["b.jpg", "a.jpg"])]]), readFolder)
    expect(readFolder).toHaveBeenCalledWith(seller, "a", ["a.jpg", "b.jpg"])
  })
})
