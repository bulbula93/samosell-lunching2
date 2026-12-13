"use client"

import { useSyncExternalStore } from "react"
import MarketplaceHeader from "@/components/layout/MarketplaceHeader"
import type { MarketplaceNavItem } from "@/components/layout/MobileNavigation"
import {
  guestMarketplaceUserState,
  useHomePersonalization,
} from "@/components/home/HomePersonalizationProvider"

// The parent can finish loading the session before this Suspense boundary hydrates.
const subscribe = () => () => {}
const clientReady = () => true
const serverReady = () => false

export default function HomeSiteHeader({ items }: { items: MarketplaceNavItem[] }) {
  const ready = useSyncExternalStore(subscribe, clientReady, serverReady)
  const session = useHomePersonalization()
  const personalization = ready ? session : null
  return (
    <MarketplaceHeader
      items={items}
      personalizationPending={!personalization?.loaded}
      userState={personalization?.userState ?? guestMarketplaceUserState}
    />
  )
}
