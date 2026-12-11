import type { SupabaseClient } from "@supabase/supabase-js"
import { isFirstFreeVipEnabled } from "@/lib/boosts"

/**
 * True while the launch promotion is on and this seller has not claimed it yet.
 * Display-only: the claim action re-checks eligibility on the server.
 */
export async function isFirstFreeVipAvailableFor(supabase: SupabaseClient, userId: string) {
  if (!isFirstFreeVipEnabled()) return false
  const { count, error } = await supabase
    .from("listing_boost_orders")
    .select("id", { count: "exact", head: true })
    .eq("seller_id", userId)
    .eq("payment_method", "promo_first_vip")
  return !error && (count ?? 0) === 0
}
