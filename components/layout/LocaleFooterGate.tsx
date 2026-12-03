"use client"

import { usePathname } from "next/navigation"
import type { ReactNode } from "react"

/** Paths that render their own localized footer. Kept tiny: no extra payload per page. */
const OWN_FOOTER_PATHS = new Set(["/ru"])

/** Hides the root (Georgian) footer on pages that render a localized one. */
export default function LocaleFooterGate({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  return pathname && OWN_FOOTER_PATHS.has(pathname) ? null : <>{children}</>
}
