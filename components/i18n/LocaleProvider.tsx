"use client"

import { createContext, useContext, useEffect, useMemo } from "react"
import { usePathname } from "next/navigation"
import { DEFAULT_LOCALE, LOCALE_TAGS, localeFromPathname, localizeHref, type Locale } from "@/lib/i18n/config"
import { createTranslator, type Messages } from "@/lib/i18n/translate"
import { ROOT_RU_MESSAGES } from "@/lib/i18n/root-ru-messages"

type I18nContextValue = { locale: Locale; messages: Messages }

const I18nContext = createContext<I18nContextValue | null>(null)

export function LocaleProvider({ locale, messages, children }: I18nContextValue & { children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, messages }), [locale, messages])
  useEffect(() => {
    // The root layout renders <html lang="ka">; keep it correct after soft navigation.
    const html = document.documentElement
    html.lang = LOCALE_TAGS[locale]
    return () => {
      html.lang = LOCALE_TAGS[DEFAULT_LOCALE]
    }
  }, [locale])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useLocale(): Locale {
  const context = useContext(I18nContext)
  const pathname = usePathname()
  return context?.locale ?? localeFromPathname(pathname)
}

export function useI18n() {
  const context = useContext(I18nContext)
  const pathname = usePathname()
  const locale = context?.locale ?? localeFromPathname(pathname)
  // Components mounted by the root layout (consent banner, install prompt) sit
  // outside the /ru provider; they use a small bundled message set instead.
  const messages = context?.messages ?? (locale === "ru" ? ROOT_RU_MESSAGES : undefined)
  return useMemo(() => ({
    locale,
    t: createTranslator(locale, messages ?? {}),
    href: (path: string) => localizeHref(path, locale),
  }), [locale, messages])
}
