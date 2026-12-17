"use client"

import { useHomePersonalization } from "@/components/home/HomePersonalizationProvider"
import RecommendedForYouRail from "@/components/listings/RecommendedForYouRail"

/** Only for people who saved their sizes: nobody else triggers the recommendations request. */
export default function HomeMySizesSection() {
  const personalization = useHomePersonalization()
  if (!personalization?.mySizes?.length) return null
  return <div className="mt-8 sm:mt-10"><RecommendedForYouRail /></div>
}
