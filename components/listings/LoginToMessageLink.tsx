"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { rememberChatIntent } from "@/lib/resume-chat"

export default function LoginToMessageLink({ href, listingSlug, className, ariaLabel, children }: {
  href: string
  listingSlug: string
  className?: string
  ariaLabel?: string
  children: ReactNode
}) {
  return (
    <Link href={href} aria-label={ariaLabel} className={className} onClick={() => rememberChatIntent(listingSlug)}>
      {children}
    </Link>
  )
}
