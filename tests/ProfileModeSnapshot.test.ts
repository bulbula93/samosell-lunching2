import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { EMPTY_EDITABLE_PROFILE, type EditableProfile } from "@/lib/profile-editor"
import {
  applyProfileModeSnapshot,
  normalizeProfileModeSnapshot,
  otherProfileMode,
  snapshotFromProfile,
  snapshotImageUrls,
  toProfileMode,
} from "@/lib/profile-mode-snapshot"

const store: EditableProfile = {
  ...EMPTY_EDITABLE_PROFILE,
  username: "shop",
  full_name: "ჩემი მაღაზია",
  bio: "ვინტაჟი",
  city: "თბილისი",
  avatar_url: "https://x/avatars/u/store-avatar.jpg",
  seller_type: "store",
  store_logo_url: "https://x/store-branding/u/logo.png",
  store_banner_url: "https://x/store-branding/u/banner.jpg",
  store_instagram: "myshop",
  store_address: "რუსთაველი 1",
  store_phone: "599000000",
}

const individual: EditableProfile = {
  ...EMPTY_EDITABLE_PROFILE,
  username: "shop",
  full_name: "გიორგი",
  bio: "პირადი კარადა",
  city: "ბათუმი",
  avatar_url: "https://x/avatars/u/me.jpg",
  seller_type: "individual",
  store_phone: "599000000",
}

describe("profile mode snapshots", () => {
  it("restores a hidden store exactly as it was", () => {
    const restored = applyProfileModeSnapshot(individual, "store", snapshotFromProfile(store))
    expect(restored.full_name).toBe("ჩემი მაღაზია")
    expect(restored.store_logo_url).toBe(store.store_logo_url)
    expect(restored.store_banner_url).toBe(store.store_banner_url)
    expect(restored.store_instagram).toBe("myshop")
    expect(restored.store_address).toBe("რუსთაველი 1")
    expect(restored.avatar_url).toBe(store.avatar_url)
    // Username and phone are shared account fields and are not touched.
    expect(restored.username).toBe("shop")
    expect(restored.store_phone).toBe("599000000")
  })

  it("restores the personal profile without bringing back store-only data", () => {
    const restored = applyProfileModeSnapshot(store, "individual", snapshotFromProfile(individual))
    expect(restored.full_name).toBe("გიორგი")
    expect(restored.bio).toBe("პირადი კარადა")
    expect(restored.city).toBe("ბათუმი")
    expect(restored.avatar_url).toBe(individual.avatar_url)
    expect(restored.store_logo_url).toBe(store.store_logo_url) // left as-is; saving as individual hides it
  })

  it("keeps current data when there is no snapshot, and never blanks the name", () => {
    expect(applyProfileModeSnapshot(individual, "store", null)).toBe(individual)
    const restored = applyProfileModeSnapshot(store, "individual", { ...snapshotFromProfile(individual), full_name: "  " })
    expect(restored.full_name).toBe("ჩემი მაღაზია")
  })

  it("rejects malformed stored data", () => {
    expect(normalizeProfileModeSnapshot(null)).toBeNull()
    expect(normalizeProfileModeSnapshot([1])).toBeNull()
    expect(normalizeProfileModeSnapshot({ full_name: 5, bio: "ok" })?.full_name).toBe("")
  })

  it("protects images still used by the hidden type", () => {
    const urls = snapshotImageUrls(snapshotFromProfile(store))
    expect(urls.has(store.store_logo_url)).toBe(true)
    expect(urls.has(store.store_banner_url)).toBe(true)
    expect(urls.has(store.avatar_url)).toBe(true)
    expect(snapshotImageUrls(undefined).size).toBe(0)
  })

  it("maps account types safely", () => {
    expect(toProfileMode("store")).toBe("store")
    expect(toProfileMode("anything")).toBe("individual")
    expect(otherProfileMode("store")).toBe("individual")
  })
})

describe("profile mode snapshot migration", () => {
  const sql = readFileSync(join(process.cwd(), "supabase", "migrations", "20261212120000_profile_mode_snapshots.sql"), "utf8")

  it("is owner-only and closed to anonymous users", () => {
    expect(sql).toContain("enable row level security")
    expect(sql).toContain("revoke all on table public.profile_mode_snapshots from public, anon")
    expect(sql.match(/auth\.uid\(\) = user_id/g)?.length).toBeGreaterThanOrEqual(5)
    expect(sql).not.toMatch(/to anon/)
    expect(sql).not.toMatch(/using \(true\)/)
  })

  it("does not touch the public profiles table", () => {
    expect(sql).not.toMatch(/alter table public\.profiles/)
  })
})
