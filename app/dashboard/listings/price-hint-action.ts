"use server"

import { buildPriceHint, type PriceHint, type PriceHintRow } from "@/lib/price-hint"
import { getCachedPublicRows } from "@/lib/public-marketplace-cache"

/** Public data from the shared cache only; a failure simply means no hint. */
export async function getPriceHintAction(input: {
  title: string
  categorySlug: string
  condition: string
  brandName?: string
}): Promise<PriceHint | null> {
  const title = String(input?.title ?? "").slice(0, 120)
  const categorySlug = String(input?.categorySlug ?? "")
  if (!title.trim() || !/^[a-z0-9-]{1,40}$/.test(categorySlug)) return null
  try {
    const { data } = await getCachedPublicRows<PriceHintRow[]>({
      table: "listings_catalog",
      select: "title, price, condition, brand_name",
      eq: [["status", "active"], ["category_slug", categorySlug], ["sale_type", "sell"]],
      order: "published_at",
      limit: 400,
    })
    return buildPriceHint({
      title, categorySlug, condition: String(input.condition ?? ""), brandName: String(input.brandName ?? "").slice(0, 80),
    }, data ?? [])
  } catch {
    return null
  }
}
