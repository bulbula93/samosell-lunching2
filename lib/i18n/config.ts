export const LOCALES = ["ka", "ru"] as const
export type Locale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: Locale = "ka"

/** BCP-47 tags used for <html lang>, hreflang and Content-Language. */
export const LOCALE_TAGS: Record<Locale, string> = { ka: "ka", ru: "ru" }

/**
 * Public routes that already have a Russian (/ru) version. Links to any other
 * route stay on the Georgian URL until that route is translated, so a Russian
 * page never links to a 404.
 */
const RU_ROUTE_PATTERNS = [/^\/$/, /^\/catalog(?:\/[a-z0-9-]+)?$/, /^\/listing\/[^/]+$/]

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value)
}

export function localeFromPathname(pathname: string | null | undefined): Locale {
  if (!pathname) return DEFAULT_LOCALE
  return pathname === "/ru" || pathname.startsWith("/ru/") ? "ru" : DEFAULT_LOCALE
}

/** "/ru/catalog/women" -> "/catalog/women"; Georgian paths are returned unchanged. */
export function stripLocalePrefix(pathname: string) {
  if (pathname === "/ru") return "/"
  return pathname.startsWith("/ru/") ? pathname.slice(3) : pathname
}

export function hasLocalizedRoute(pathname: string, locale: Locale) {
  if (locale === DEFAULT_LOCALE) return true
  return RU_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname))
}

/**
 * Returns the URL of `href` in `locale`. Only internal, root-relative paths are
 * rewritten; external URLs, anchors and untranslated routes are left as-is.
 */
export function localizeHref(href: string, locale: Locale) {
  if (!href.startsWith("/") || href.startsWith("//")) return href
  const match = /^([^?#]*)(.*)$/.exec(href)
  const path = stripLocalePrefix(match?.[1] || "/")
  const rest = match?.[2] ?? ""
  if (locale === DEFAULT_LOCALE) return `${path}${rest}`
  if (!hasLocalizedRoute(path, locale)) return `${path}${rest}`
  return `${path === "/" ? "/ru" : `/ru${path}`}${rest}`
}
