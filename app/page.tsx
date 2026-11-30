import type { Metadata } from "next"
import HomeView from "./home-view"
import { absoluteUrl, buildLanguageAlternates } from "@/lib/seo"
import { SITE_NAME } from "@/lib/site"

// Was 60s: every regeneration costs ~0.3s of CPU, so a busy homepage re-rendered up to
// 1,440x/day and alone used most of the Hobby Fluid CPU allowance. Listing create/edit/
// status/delete/moderation actions call revalidatePath("/"), so new items still appear
// immediately; the 10-minute window only bounds background refreshes.
export const revalidate = 600

// Home targets the head terms seen in Search Console: "ახალი/მეორადი ტანსაცმელი ონლაინ".
const HOME_TITLE = "ახალი და მეორადი ტანსაცმელი ონლაინ — იყიდე და გაყიდე საქართველოში"
const HOME_DESCRIPTION = "იყიდე და გაყიდე ახალი და მეორადი ტანსაცმელი, ფეხსაცმელი, ჩანთები და სუნამოები მთელ საქართველოში. განცხადება უფასოა, საკომისიო — 0%."

export const metadata: Metadata = {
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  alternates: buildLanguageAlternates("/", "ka"),
  openGraph: {
    title: `${SITE_NAME} — ახალი და მეორადი ტანსაცმელი ონლაინ`,
    description: HOME_DESCRIPTION,
    url: absoluteUrl("/"),
    type: "website",
    locale: "ka_GE",
    alternateLocale: ["ru_GE"],
    images: [{ url: absoluteUrl("/og-cover.png") }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — ახალი და მეორადი ტანსაცმელი ონლაინ`,
    description: HOME_DESCRIPTION,
    images: [absoluteUrl("/og-cover.png")],
  },
}

export default function Home() {
  return <HomeView locale="ka" />
}
