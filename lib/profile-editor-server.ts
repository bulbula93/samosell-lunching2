import "server-only"
import type { SupabaseClient } from "@supabase/supabase-js"
import { EMPTY_EDITABLE_PROFILE, type EditableProfile } from "@/lib/profile-editor"
import { readOwnStorePhone } from "@/lib/store-phone-server"
import { normalizeStoreHero } from "@/lib/store-hero"
import { normalizeProfileModeSnapshot, type ProfileMode, type ProfileModeSnapshots } from "@/lib/profile-mode-snapshot"

export async function loadEditableProfile(supabase: SupabaseClient, userId: string): Promise<EditableProfile> {
  const [{ data, error }, storePhone] = await Promise.all([supabase.from("profiles")
    .select("username, full_name, bio, city, avatar_url, seller_type, store_logo_url, store_banner_url, store_whatsapp, store_telegram, store_instagram, store_facebook, store_website, store_hours, store_address, store_map_url, tiktok_username, tiktok_live_until")
    .eq("id", userId).maybeSingle(), readOwnStorePhone(userId).catch(() => undefined)])
  // Never substitute a blank form for an existing profile that failed to load.
  if (error || storePhone === undefined) throw new Error("პროფილის ჩატვირთვა ვერ მოხერხდა — განაახლე გვერდი და სცადე ხელახლა")

  const heroResponse = data?.seller_type === "store"
    ? await supabase.from("profiles").select("store_hero").eq("id", userId).maybeSingle()
    : null
  if (heroResponse?.error && !["42703", "PGRST204"].includes(heroResponse.error.code)) {
    throw new Error("მაღაზიის ტექსტების ჩატვირთვა ვერ მოხერხდა — სცადე ხელახლა")
  }

  return {
    ...EMPTY_EDITABLE_PROFILE,
    ...Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [key, value ?? ""])),
    store_phone: storePhone ?? "",
    store_hero: normalizeStoreHero(heroResponse?.data?.store_hero),
  }
}

/**
 * Loads the owner's hidden account-type data (RLS: owner only).
 * Returns {} when the table is not deployed yet; switching then fails safely
 * with an error instead of losing data.
 */
export async function loadProfileModeSnapshots(supabase: SupabaseClient, userId: string): Promise<ProfileModeSnapshots> {
  const { data, error } = await supabase.from("profile_mode_snapshots").select("mode, data").eq("user_id", userId)
  if (error) return {}
  const snapshots: ProfileModeSnapshots = {}
  for (const row of data ?? []) {
    const snapshot = normalizeProfileModeSnapshot(row.data)
    const mode = row.mode === "store" || row.mode === "individual" ? (row.mode as ProfileMode) : null
    if (snapshot && mode) snapshots[mode] = snapshot
  }
  return snapshots
}
