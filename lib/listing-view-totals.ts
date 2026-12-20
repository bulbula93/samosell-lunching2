import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { withQueryTimeout } from "@/lib/supabase/query-timeout"

const LIMIT = 1000

/**
 * Real views per listing: distinct visitors per day. listings.views_count is a legacy column that is no longer updated.
 * The table is readable only by the server, so use the result for ranking or admin pages, not as public data.
 * Never throws: null means unavailable (timeout, or a Preview without server credentials).
 */
export async function loadListingViewTotals(timeoutMs = 5000): Promise<Map<string, number> | null> {
  try {
    const { data, error } = await withQueryTimeout(createAdminClient()
      .from("listing_view_totals")
      .select("listing_id, measured_views")
      .order("measured_views", { ascending: false })
      .limit(LIMIT), timeoutMs)
    return error ? null : new Map((data ?? []).map((row) => [String(row.listing_id), Number(row.measured_views)]))
  } catch { return null }
}
