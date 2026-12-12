import type { EditableProfile } from "@/lib/profile-editor"
import { normalizeStoreHero, type StoreHeroContent } from "@/lib/store-hero"

export type ProfileMode = "individual" | "store"

/** Profile fields that belong to one account type and are hidden, not deleted, on switch. */
export type ProfileModeSnapshot = {
  full_name: string
  bio: string
  city: string
  avatar_url: string
  store_logo_url: string
  store_banner_url: string
  store_hero: StoreHeroContent
  store_whatsapp: string
  store_telegram: string
  store_instagram: string
  store_facebook: string
  store_website: string
  store_hours: string
  store_address: string
  store_map_url: string
}

export type ProfileModeSnapshots = Partial<Record<ProfileMode, ProfileModeSnapshot>>

const STRING_KEYS = [
  "full_name", "bio", "city", "avatar_url", "store_logo_url", "store_banner_url",
  "store_whatsapp", "store_telegram", "store_instagram", "store_facebook", "store_website",
  "store_hours", "store_address", "store_map_url",
] as const

/** Store-only keys: never restored into an individual profile. */
const STORE_ONLY_KEYS = new Set<string>([
  "store_logo_url", "store_banner_url", "store_hero", "store_whatsapp", "store_telegram",
  "store_instagram", "store_facebook", "store_website", "store_hours", "store_address", "store_map_url",
])

export function toProfileMode(value?: string | null): ProfileMode {
  return value === "store" ? "store" : "individual"
}

export function otherProfileMode(mode: ProfileMode): ProfileMode {
  return mode === "store" ? "individual" : "store"
}

export function snapshotFromProfile(profile: EditableProfile): ProfileModeSnapshot {
  const snapshot = Object.fromEntries(STRING_KEYS.map((key) => [key, String(profile[key] ?? "")])) as Omit<ProfileModeSnapshot, "store_hero">
  return { ...snapshot, store_hero: normalizeStoreHero(profile.store_hero) }
}

export function normalizeProfileModeSnapshot(raw: unknown): ProfileModeSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  const snapshot = Object.fromEntries(STRING_KEYS.map((key) => [key, typeof record[key] === "string" ? record[key] : ""])) as Omit<ProfileModeSnapshot, "store_hero">
  return { ...snapshot, store_hero: normalizeStoreHero(record.store_hero) }
}

/**
 * Restores a hidden account type's data on top of the current profile.
 * An individual snapshot only restores personal identity fields.
 * An empty saved name never overwrites the current one.
 */
export function applyProfileModeSnapshot(profile: EditableProfile, mode: ProfileMode, snapshot?: ProfileModeSnapshot | null): EditableProfile {
  if (!snapshot) return profile
  const next: EditableProfile = { ...profile }
  for (const key of STRING_KEYS) {
    if (mode === "individual" && STORE_ONLY_KEYS.has(key)) continue
    if (key === "full_name" && !snapshot.full_name.trim()) continue
    next[key] = snapshot[key]
  }
  if (mode === "store") next.store_hero = normalizeStoreHero(snapshot.store_hero)
  return next
}

/** Image URLs a snapshot still points to; these files must not be deleted from Storage. */
export function snapshotImageUrls(snapshot?: ProfileModeSnapshot | null): Set<string> {
  return new Set([snapshot?.avatar_url, snapshot?.store_logo_url, snapshot?.store_banner_url].filter((url): url is string => Boolean(url)))
}
