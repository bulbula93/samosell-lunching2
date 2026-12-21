import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"

/**
 * Visitors and signed-in users cannot read profiles.store_phone from the
 * database, so numbers cannot be collected in bulk. These helpers read it with
 * the service role. The caller must authorize first: pass only the signed-in
 * user's own id to readOwnStorePhone, and call readStorePhonesForAdmin only
 * after requireAdminUser.
 */
export async function readOwnStorePhone(userId: string): Promise<string | null> {
  const { data, error } = await createAdminClient().from("profiles").select("store_phone").eq("id", userId).maybeSingle()
  if (error) throw new Error("STORE_PHONE_READ_FAILED", { cause: error })
  return typeof data?.store_phone === "string" ? data.store_phone : null
}

/** Safe for public pages: says whether a number exists, never the number. */
export async function hasStorePhone(sellerId: string): Promise<boolean> {
  // Previews and the CI fixture build run without the service role.
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return false
  return Boolean((await readOwnStorePhone(sellerId))?.trim())
}

export async function readStorePhonesForAdmin(): Promise<Map<string, string>> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) return new Map()
  const { data, error } = await createAdminClient().from("profiles").select("id, store_phone")
    .eq("seller_type", "store").not("store_phone", "is", null).limit(1000)
  if (error) throw new Error("STORE_PHONES_READ_FAILED", { cause: error })
  return new Map((data ?? []).map((row) => [row.id as string, row.store_phone as string]))
}
