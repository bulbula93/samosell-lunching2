import AdBanner from "@/components/ads/AdBanner"
import AdPlaceholder from "@/components/ads/AdPlaceholder"
import type { AdPlacementKey, AdRecord } from "@/lib/ads"

export default function AdPlacement({
  placementKey,
  ad,
  pagePath,
  variant = "compact",
}: {
  placementKey: AdPlacementKey
  ad?: AdRecord
  pagePath: string
  variant?: "compact" | "wide"
}) {
  return ad ? <AdBanner ad={ad} pagePath={pagePath} variant={variant} /> : <AdPlaceholder placementKey={placementKey} />
}
