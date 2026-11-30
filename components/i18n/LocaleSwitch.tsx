"use client"

import { usePathname } from "next/navigation"
import { localeFromPathname } from "@/lib/i18n/config"

/**
 * The root layout is shared by every locale and cannot read the URL without
 * becoming dynamic. It renders server content for each locale and this switch
 * keeps the one matching the current path (known during SSR and on soft
 * navigation), so cached pages stay static.
 */
export default function LocaleSwitch({ ka, ru }: { ka: React.ReactNode; ru: React.ReactNode }) {
  return localeFromPathname(usePathname()) === "ru" ? ru : ka
}
