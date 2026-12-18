import { recommendedListingSizeType } from "@/lib/marketplace-options"
import { normalizeSizePreferences, sizePreferenceOptions } from "@/lib/size-preferences"

// Keep the actual profile values out of shareable URLs and analytics.
export const MY_SIZE = "mine"

export function catalogSizeGroup(filters: Record<string, string | undefined>) {
  const { category = "", item_type, topic, gender } = filters
  if (["perfume", "accessories", "bags"].includes(category)) return null
  const audience = ["women", "men", "kids"].includes(category) ? category : gender
  const kind = category === "footwear" ? category : item_type || topic || category
  // Gender alone cannot distinguish a shoe shortcut from a clothing shortcut.
  if (!kind) return null
  if (["bags", "accessories", "perfume"].includes(kind)) return null
  return recommendedListingSizeType(kind, audience)
}

export function catalogSavedSizes(group: ReturnType<typeof catalogSizeGroup>, saved: unknown) {
  if (!group) return []
  return sizePreferenceOptions([], normalizeSizePreferences(saved))
    .find((item) => item.type === group)?.options.map((item) => item.label) ?? []
}
