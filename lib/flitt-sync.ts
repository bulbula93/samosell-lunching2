import "server-only"

import { fetchFlittOrderStatus, getFlittReadiness, type FlittAttemptStatus } from "@/lib/flitt"
import { failFlittAdPayment, finalizeFlittAdPayment, reverseFlittAdPayment } from "@/lib/flitt-ad"
import { ensureFlittBoostActivated, failFlittBoostPayment, isFlittTerminalFailure, reverseFlittBoostPayment } from "@/lib/flitt-boost"
import { createAdminClient } from "@/lib/supabase/admin"

export const FLITT_SYNC_ATTEMPT_COLUMNS = "id, order_id, boost_order_id, ad_order_id, amount, currency, merchant_id, provider_payment_id, status, mode, purpose, created_at"

export type FlittSyncAttempt = {
  id: string
  order_id: string
  boost_order_id: string | null
  ad_order_id: string | null
  amount: number
  currency: string
  merchant_id: string
  provider_payment_id: string | null
  status: FlittAttemptStatus
  mode: string
  purpose: string
  created_at: string
}

/**
 * Ask Flitt for the signed authoritative status, store it, and bring the related
 * order in line. Shared by the admin check, the result page and the recovery job.
 */
export async function syncFlittAttempt(
  attempt: FlittSyncAttempt,
  options: { activateApproved?: boolean } = {},
): Promise<FlittAttemptStatus> {
  const verified = await fetchFlittOrderStatus({
    orderId: attempt.order_id,
    amount: attempt.amount,
    currency: attempt.currency,
    merchantId: attempt.merchant_id,
    providerPaymentId: attempt.provider_payment_id,
    status: attempt.status,
  })
  const providerStatus = verified.providerStatus.trim().toLowerCase()
  const approved = verified.nextStatus === "approved" && providerStatus === "approved"
  const now = new Date().toISOString()
  const admin = createAdminClient()

  // Compare-and-set: a callback may have stored a newer state while we waited
  // for Flitt. Never overwrite it with this older snapshot.
  const { data: stored, error } = await admin
    .from("flitt_payment_attempts")
    .update({
      provider_payment_id: attempt.provider_payment_id ?? verified.paymentId,
      status: verified.nextStatus,
      provider_status: verified.providerStatus || null,
      response_status: verified.responseStatus || null,
      ...(approved ? { provider_verified_at: now, provider_verification_source: "status_api" } : {}),
      updated_at: now,
    })
    .eq("id", attempt.id)
    .eq("status", attempt.status)
    .select("id")
    .maybeSingle()
  if (error) throw error

  if (!stored) {
    const { data: current, error: currentError } = await admin
      .from("flitt_payment_attempts")
      .select("status")
      .eq("id", attempt.id)
      .maybeSingle()
    if (currentError) throw currentError
    if (!current) throw new Error("Flitt attempt no longer exists")
    return current.status as FlittAttemptStatus
  }

  if (attempt.purpose === "boost_order" && attempt.boost_order_id) {
    if (approved) {
      if (options.activateApproved !== false) await ensureFlittBoostActivated(attempt.boost_order_id)
    } else if (verified.nextStatus === "reversed") {
      await reverseFlittBoostPayment(attempt.boost_order_id)
    } else if (verified.nextStatus !== "approved" && isFlittTerminalFailure(providerStatus)) {
      await failFlittBoostPayment(attempt.boost_order_id, providerStatus)
    }
  }

  if (attempt.purpose === "ad_order" && attempt.ad_order_id) {
    if (approved) await finalizeFlittAdPayment(attempt.ad_order_id)
    else if (verified.nextStatus === "reversed") await reverseFlittAdPayment(attempt.ad_order_id)
    else if (verified.nextStatus !== "approved" && isFlittTerminalFailure(providerStatus)) await failFlittAdPayment(attempt.ad_order_id)
  }

  return verified.nextStatus as FlittAttemptStatus
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/**
 * Recovers orders whose Flitt callback was lost. Costs one or two small queries
 * when nothing is waiting. Orders older than 48 hours are retried once a day.
 */
export async function reconcileFlittPayments(limit = 4) {
  if (!getFlittReadiness().liveEnabled) return { enabled: false, attempted: 0, failed: 0 }

  const started = Date.now()
  const admin = createAdminClient()
  const recent = new Date(started - 10 * MINUTE).toISOString()
  const [boosts, ads] = await Promise.all([
    admin
      .from("listing_boost_orders")
      .select("id, created_at, last_payment_sync_at")
      .eq("payment_provider", "flitt")
      .in("status", ["pending_payment", "under_review", "approved"])
      .or(`last_payment_sync_at.is.null,last_payment_sync_at.lte.${recent}`)
      .order("last_payment_sync_at", { ascending: true, nullsFirst: true })
      .limit(50),
    admin
      .from("flitt_payment_attempts")
      .select(FLITT_SYNC_ATTEMPT_COLUMNS)
      .eq("mode", "live")
      .eq("purpose", "ad_order")
      .eq("status", "pending")
      .lte("updated_at", recent)
      .order("updated_at", { ascending: true })
      .limit(1),
  ])
  if (boosts.error) throw boosts.error
  if (ads.error) throw ads.error

  const dueIds = (boosts.data ?? [])
    .filter((order) => {
      if (started - Date.parse(order.created_at) < 48 * HOUR || !order.last_payment_sync_at) return true
      return started - Date.parse(order.last_payment_sync_at) >= 24 * HOUR
    })
    .slice(0, limit)
    .map((order) => String(order.id))

  let attempts = (ads.data ?? []) as FlittSyncAttempt[]
  if (dueIds.length > 0) {
    // Mark before calling Flitt so one broken order cannot starve the others.
    const { error: touchError } = await admin
      .from("listing_boost_orders")
      .update({ last_payment_sync_at: new Date(started).toISOString() })
      .in("id", dueIds)
    if (touchError) throw touchError
    const { data, error } = await admin
      .from("flitt_payment_attempts")
      .select(FLITT_SYNC_ATTEMPT_COLUMNS)
      .eq("mode", "live")
      .eq("purpose", "boost_order")
      .in("boost_order_id", dueIds)
    if (error) throw error
    attempts = [...((data ?? []) as FlittSyncAttempt[]), ...attempts]
  }

  let attempted = 0
  let failed = 0
  for (const attempt of attempts) {
    if (Date.now() - started > 35_000) break
    attempted += 1
    try {
      await syncFlittAttempt(attempt)
    } catch (error) {
      failed += 1
      console.error("[flitt] recovery failed", {
        orderId: attempt.order_id,
        message: error instanceof Error ? error.message : "unknown_error",
      })
    }
  }
  return { enabled: true, attempted, failed }
}
