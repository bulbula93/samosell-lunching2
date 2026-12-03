import SeoGuidePage from "@/components/seo/SeoGuidePage"
import { buildSeoGuideMetadata } from "@/lib/seo-guides"
import { RU_LANDING } from "@/lib/seo-ru"

export const metadata = buildSeoGuideMetadata(RU_LANDING)

export default function RussianLandingPage() {
  return <SeoGuidePage guide={RU_LANDING} />
}
