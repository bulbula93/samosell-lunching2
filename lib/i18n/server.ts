import "server-only"
import { cache } from "react"
import { DEFAULT_LOCALE, localizeHref, type Locale } from "./config"
import { createTranslator } from "./translate"
import { RU_MESSAGES } from "./ru-messages"

// React.cache is scoped to one server render, so this is a per-request store.
// Pages call setRequestLocale() before rendering; server components read it.
const localeStore = cache(() => ({ locale: DEFAULT_LOCALE as Locale }))

export function setRequestLocale(locale: Locale) {
  localeStore().locale = locale
}

export function getRequestLocale(): Locale {
  return localeStore().locale
}

export function getMessages(locale: Locale) {
  return locale === "ru" ? RU_MESSAGES : {}
}

export function getServerI18n(locale: Locale = getRequestLocale()) {
  return {
    locale,
    t: createTranslator(locale, getMessages(locale)),
    href: (path: string) => localizeHref(path, locale),
  }
}
