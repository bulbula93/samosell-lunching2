import "server-only"

import { invalidatePublicMarketplace } from "@/lib/public-marketplace-invalidation"
import { scheduleGrowthMetaDelivery } from "@/lib/growth/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { notifyAdminBoostPurchase } from "@/lib/admin-activity-email"

export type FlittBoostFinalizeResult = {
  order_id: string
  listing_id: string
  status: string
  starts_at: string | null
  ends_at: string | null
  activated: boolean
}

export type FlittBoostReversalResult = {
  order_id: string
  listing_id: string
  status: string
  reconciled: boolean
  changed: boolean
}

export async function finalizeFlittBoostPayment(orderId: string) {
  const safeOrderId = String(orderId ?? "").trim()
  if (!safeOrderId) throw new Error("Flitt boost order id is required")

  const { data, error } = await createAdminClient().rpc("finalize_flitt_boost_payment", {
    p_order_id: safeOrderId,
  })

  if (error) throw error
  const result = data as FlittBoostFinalizeResult

  scheduleGrowthMetaDelivery()
  if (result.activated) {
    invalidatePublicMarketplace()
    await notifyAdminBoostPurchase(safeOrderId, "Flitt")
  }

  return result
}

export async function reverseFlittBoostPayment(orderId: string) {
  const safeOrderId = String(orderId ?? "").trim()
  if (!safeOrderId) throw new Error("Flitt boost order id is required")

  const { data, error } = await createAdminClient().rpc("reverse_flitt_boost_payment", {
    p_order_id: safeOrderId,
  })

  if (error) throw error
  if ((data as FlittBoostReversalResult)?.changed) invalidatePublicMarketplace()
  return data as FlittBoostReversalResult
}

const OPEN_BOOST_STATUSES = ["pending_payment", "under_review", "approved"]

/** Final provider outcomes after which this checkout can no longer be paid. */
export function isFlittTerminalFailure(providerStatus: unknown) {
  return ["declined", "expired"].includes(String(providerStatus ?? "").trim().toLowerCase())
}

/** Activates an approved payment once; already delivered orders keep their state. */
export async function ensureFlittBoostActivated(orderId: string): Promise<string> {
  const { data, error } = await createAdminClient()
    .from("listing_boost_orders")
    .select("status, paid_at")
    .eq("id", orderId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error("Flitt boost order not found")
  if (OPEN_BOOST_STATUSES.includes(data.status)) return (await finalizeFlittBoostPayment(orderId)).status
  if (!data.paid_at) throw new Error(`Flitt payment approved but boost order is ${data.status}`)
  return data.status
}

/**
 * Closes an unpaid order after Flitt reported it declined or expired, so the
 * seller can buy the same package again. Paid or active orders never match.
 */
export async function failFlittBoostPayment(orderId: string, providerStatus: string) {
  const status = providerStatus.trim().toLowerCase()
  if (!isFlittTerminalFailure(status)) throw new Error("Flitt status is not a terminal failure")
  const admin = createAdminClient()
  const now = new Date().toISOString()
  const { data, error } = await admin
    .from("listing_boost_orders")
    .update({
      status: "cancelled",
      provider_status: status,
      cancelled_at: now,
      last_payment_sync_at: now,
      failure_reason: status === "expired"
        ? "გადახდის ვადა ამოიწურა. შეგიძლია პაკეტი თავიდან შეიძინო."
        : "ბანკმა გადახდა უარყო. შეგიძლია პაკეტი თავიდან შეიძინო.",
    })
    .eq("id", orderId)
    .eq("payment_provider", "flitt")
    .in("status", ["pending_payment", "under_review"])
    .is("paid_at", null)
    .select("id, seller_id")
    .maybeSingle()
  if (error) throw error
  if (!data) return false

  const { error: eventError } = await admin.from("listing_boost_order_events").insert({
    order_id: data.id,
    seller_id: data.seller_id,
    source: "system",
    event_type: status === "expired" ? "payment_expired" : "payment_failed",
    provider_status: status,
    message: "Verified Flitt terminal status closed the unpaid order.",
    event_key: `${data.id}:provider:${status}`,
  })
  // The order is already closed and its transition is audited by a trigger.
  if (eventError) console.error("[flitt] failure event was not stored", { orderId, code: eventError.code })
  return true
}
