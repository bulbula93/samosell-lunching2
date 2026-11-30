import type { Metadata } from "next"
import HomeView from "../home-view"
import { absoluteUrl, buildLanguageAlternates } from "@/lib/seo"
import { SITE_NAME } from "@/lib/site"

export const revalidate = 600

// Targets Russian-language queries in Georgia ("секонд хенд Тбилиси", "б/у одежда Грузия").
const HOME_TITLE = "Одежда б/у и новая в Грузии — купить и продать онлайн"
const HOME_DESCRIPTION = "Покупайте и продавайте новую и б/у одежду, обувь, сумки и парфюмерию в Тбилиси, Батуми и по всей Грузии. Объявления бесплатно, комиссия — 0%."

export const metadata: Metadata = {
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  alternates: buildLanguageAlternates("/", "ru"),
  openGraph: {
    title: `${SITE_NAME} — одежда б/у и новая в Грузии`,
    description: HOME_DESCRIPTION,
    url: absoluteUrl("/ru"),
    type: "website",
    locale: "ru_GE",
    alternateLocale: ["ka_GE"],
    images: [{ url: absoluteUrl("/og-cover.png") }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — одежда б/у и новая в Грузии`,
    description: HOME_DESCRIPTION,
    images: [absoluteUrl("/og-cover.png")],
  },
}

export default function RussianHome() {
  return <HomeView locale="ru" />
}
