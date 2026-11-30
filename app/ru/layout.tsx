import type { Metadata } from "next"
import { LocaleProvider } from "@/components/i18n/LocaleProvider"
import { RU_MESSAGES } from "@/lib/i18n/ru-messages"
import { absoluteUrl, SITE_DESCRIPTION_RU } from "@/lib/seo"
import { SITE_NAME } from "@/lib/site"

export const metadata: Metadata = {
  description: SITE_DESCRIPTION_RU,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "ru_GE",
    alternateLocale: ["ka_GE"],
    description: SITE_DESCRIPTION_RU,
    images: [{ url: absoluteUrl("/og-cover.png") }],
  },
}

// The root layout renders <html lang="ka">. This inline script corrects it
// before first paint (crawlers that run JS, browser translate prompts, screen
// readers); next.config.ts also sends `Content-Language: ru` for /ru.
const SET_LANG = `document.documentElement.lang="ru"`

export default function RussianLayout({ children }: { children: React.ReactNode }) {
  return (
    <LocaleProvider locale="ru" messages={RU_MESSAGES}>
      <script dangerouslySetInnerHTML={{ __html: SET_LANG }} />
      {children}
    </LocaleProvider>
  )
}
