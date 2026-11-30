"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { hasLocalizedRoute, localeFromPathname, localizeHref, stripLocalePrefix, type Locale } from "@/lib/i18n/config"

const LABELS: Record<Locale, { short: string; name: string }> = {
  ka: { short: "ქარ", name: "ქართული" },
  ru: { short: "Рус", name: "Русский" },
}

/**
 * Plain links (not a cookie) so every language version keeps its own crawlable,
 * cacheable URL. On a page without a Russian version the Russian link points to
 * the Russian homepage instead of a 404.
 */
export default function LanguageSwitcher({ className = "" }: { className?: string }) {
  const pathname = usePathname() ?? "/"
  const searchParams = useSearchParams()
  const current = localeFromPathname(pathname)
  const basePath = stripLocalePrefix(pathname)
  const query = searchParams?.toString()
  const target = (locale: Locale) => {
    if (!hasLocalizedRoute(basePath, locale)) return localizeHref("/", locale)
    return localizeHref(query ? `${basePath}?${query}` : basePath, locale)
  }

  return (
    <nav aria-label="ენა / Язык" className={`inline-flex items-center rounded-full border border-line bg-white p-0.5 text-xs font-bold ${className}`}>
      {(["ka", "ru"] as const).map((locale) => {
        const active = locale === current
        return (
          <Link
            key={locale}
            href={target(locale)}
            hrefLang={locale}
            lang={locale}
            aria-current={active ? "true" : undefined}
            title={LABELS[locale].name}
            prefetch={false}
            className={`inline-flex min-h-9 min-w-11 items-center justify-center rounded-full px-2.5 transition ${active ? "bg-brand text-white" : "text-text-soft hover:bg-brand-soft hover:text-brand"}`}
          >
            {LABELS[locale].short}
          </Link>
        )
      })}
    </nav>
  )
}
