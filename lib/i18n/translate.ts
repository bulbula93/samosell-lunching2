import type { Locale } from "./config"

export type Messages = Readonly<Record<string, string>>
export type TranslateVars = Record<string, string | number>
export type Translate = (text: string, vars?: TranslateVars) => string

function interpolate(text: string, vars?: TranslateVars) {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole))
}

/**
 * Gettext-style translator. The Georgian source text is the message key, so a
 * string without a Russian entry simply stays Georgian instead of breaking.
 */
export function createTranslator(locale: Locale, messages: Messages): Translate {
  if (locale === "ka") return (text, vars) => interpolate(text, vars)
  return (text, vars) => interpolate(messages[text] ?? text, vars)
}
