"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { parsePickCommand, picksPath } from "@/lib/admin-picks"
import { requireAdminUser } from "@/lib/auth"
import { invalidatePublicMarketplace } from "@/lib/public-marketplace-invalidation"
import { evaluateSocialAction } from "@/lib/social/policy-gateway"
import { currentSocialRuntime } from "@/lib/social/runtime"
import { createSocialStore } from "@/lib/social/supabase-store"

function back(formData: FormData, result: { ok?: string; error?: string }): never {
  revalidatePath("/admin/picks")
  redirect(picksPath({
    q: String(formData.get("q") ?? "").slice(0, 80),
    filter: String(formData.get("filter") ?? ""),
    sort: String(formData.get("sort") ?? ""),
    page: Number(formData.get("page")),
    ...result,
  }))
}

/** Database errors are fixed codes raised by the admin functions; anything else is shown as a generic failure. */
function code(message?: string) {
  return message && /^[a-z_]{3,40}$/.test(message) ? message : "failed"
}

/** The database functions check the admin role again, so the page is not the only guard. */
export async function pickListingsAction(formData: FormData) {
  const { supabase } = await requireAdminUser("/dashboard")
  const command = parsePickCommand(formData)
  if (command.kind === "error") back(formData, { error: command.code })

  if (command.kind === "social") {
    const { data, error } = await supabase.rpc("admin_set_social_picks", { p_listing_ids: command.listingIds, p_mode: command.mode })
    if (error) back(formData, { error: code(error.message) })
    revalidatePath("/admin/social")
    back(formData, { ok: `social_${command.mode}_${Number(data ?? 0)}` })
  }

  let ok: string
  if (command.kind === "gift") {
    const { data, error } = await supabase.rpc("admin_gift_listing_boosts", { p_listing_ids: command.listingIds, p_product_id: command.productId, p_weeks: command.weeks })
    if (error) back(formData, { error: code(error.message) })
    const result = data as { granted?: number; skipped?: number } | null
    ok = `gift_${Number(result?.granted ?? 0)}_${Number(result?.skipped ?? 0)}`
  } else {
    const { error } = await supabase.rpc("admin_remove_free_boost", { p_listing_id: command.listingId, p_product_id: command.productId })
    if (error) back(formData, { error: code(error.message) })
    ok = "removed"
  }
  // Show the change on the site now instead of after the 10-minute homepage cache.
  invalidatePublicMarketplace()
  revalidatePath("/catalog")
  revalidatePath("/admin/boosts")
  back(formData, { ok })
}

export async function setPicksOnlyAction(formData: FormData) {
  const { user } = await requireAdminUser("/dashboard")
  const runtime = currentSocialRuntime()
  const store = createSocialStore(runtime)
  if (!store) back(formData, { error: "social_unavailable" })
  const picksOnly = formData.get("picksOnly") === "true"
  let failed = false
  try {
    const control = await store.getControl()
    const decision = evaluateSocialAction({ actor: "human_admin", action: "change_settings", runtime, control, settings: {} })
    if (decision.decision === "deny") failed = true
    else {
      await store.updateControl({ picksOnly }, user.id)
      await store.appendAudit({ actorType: "human", actor: user.id, action: "change_settings", decision: "success", reason: "settings_saved", resourceType: "social_control", resourceId: "singleton", details: { picks_only: picksOnly } })
    }
  } catch { failed = true }
  // Outside the try: redirect() works by throwing.
  back(formData, failed ? { error: "failed" } : { ok: "selection_saved" })
}
