"use client"

import Link from "next/link"
import { useEffect } from "react"
import { usePathname } from "next/navigation"
import type { MarketplaceUserState } from "@/components/layout/MobileNavigation"

type NavKey = "home" | "catalog" | "sell" | "messages" | "profile"

function Icon({ name }: { name: NavKey }) {
  const common = "h-5 w-5"
  if (name === "home") {
    return <svg aria-hidden="true" viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V10Z" /></svg>
  }
  if (name === "catalog") {
    return <svg aria-hidden="true" viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M4 5h6v6H4V5Zm10 0h6v6h-6V5ZM4 15h6v4H4v-4Zm10 0h6v4h-6v-4Z" /></svg>
  }
  if (name === "sell") {
    return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
  }
  if (name === "messages") {
    return <svg aria-hidden="true" viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" /></svg>
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 9a7 7 0 0 0-14 0" /></svg>
}

/** Listing detail and listing create/edit pages have their own fixed bottom bar. */
export function hidesMobileBottomNavigation(pathname: string) {
  return /^\/listing\/[^/]+\/?$/.test(pathname)
    || pathname === "/dashboard/listings/new"
    || /^\/dashboard\/listings\/[^/]+\/edit\/?$/.test(pathname)
}

export default function MobileBottomNavigation({ userState }: { userState: MarketplaceUserState }) {
  const pathname = usePathname() ?? ""
  const hideForChatThread = pathname.startsWith("/dashboard/chats/")
  // Pages with their own bottom action bar (contact seller, wizard navigation) give the
  // nav's ~87px back to that bar instead of stacking two fixed bars on a phone.
  const hideForOwnActionBar = hidesMobileBottomNavigation(pathname)
  const hidden = hideForChatThread || hideForOwnActionBar
  const sellHref = userState.signedIn ? "/dashboard/listings/new" : "/login?next=%2Fdashboard%2Flistings%2Fnew"
  const messagesHref = userState.signedIn ? "/dashboard/chats" : "/login"
  const profileHref = userState.signedIn ? "/dashboard/profile" : "/login"
  const unreadChats = userState.unreadChats ?? 0

  useEffect(() => {
    const previousPaddingBottom = document.body.style.paddingBottom
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 767px)") : null

    const root = document.documentElement
    if (hideForOwnActionBar) root.style.setProperty("--mobile-nav-offset", "0px")

    const syncBodyPadding = () => {
      document.body.style.paddingBottom =
        media?.matches && !hidden
          ? "calc(var(--mobile-nav-offset) + env(safe-area-inset-bottom))"
          : previousPaddingBottom
    }

    syncBodyPadding()
    media?.addEventListener("change", syncBodyPadding)
    return () => {
      media?.removeEventListener("change", syncBodyPadding)
      document.body.style.paddingBottom = previousPaddingBottom
      if (hideForOwnActionBar) root.style.removeProperty("--mobile-nav-offset")
    }
  }, [hidden, hideForOwnActionBar])

  if (hidden) return null

  const active = (key: NavKey) => {
    if (key === "home") return pathname === "/"
    if (key === "catalog") return pathname.startsWith("/catalog")
    if (key === "sell") return pathname === "/sell-fast" || pathname.startsWith("/dashboard/listings/new")
    if (key === "messages") return pathname.startsWith("/dashboard/chats")
    return pathname === "/dashboard" || pathname.startsWith("/dashboard/profile")
  }

  const itemClass = (key: NavKey) =>
    `relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] transition-colors ${active(key) ? "font-bold text-brand" : "font-medium text-text-soft"}`

  // Variant B: the active tab sits in a soft brand-tinted pill so the current page is
  // obvious without relying on text colour alone.
  const pillClass = (key: NavKey) =>
    `relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${active(key) ? "bg-brand-soft" : "bg-transparent"}`

  return (
    <nav
      id="mobile-bottom-navigation"
      aria-label="მობილური სწრაფი ნავიგაცია"
      className="fixed inset-x-0 bottom-0 z-[70] border-t border-line bg-white/95 px-2 pt-1 shadow-[0_-4px_16px_rgba(7,63,59,0.05)] backdrop-blur md:hidden"
      style={{ paddingBottom: "max(0.35rem, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 items-center">
        <Link href="/" data-mobile-nav-item aria-current={active("home") ? "page" : undefined} className={itemClass("home")}>
          <span data-mobile-nav-pill className={pillClass("home")}>
            <Icon name="home" />
          </span>
          <span data-mobile-nav-label>მთავარი</span>
        </Link>

        <Link href="/catalog" data-mobile-nav-item aria-current={active("catalog") ? "page" : undefined} className={itemClass("catalog")}>
          <span data-mobile-nav-pill className={pillClass("catalog")}>
            <Icon name="catalog" />
          </span>
          <span data-mobile-nav-label>კატალოგი</span>
        </Link>

        <Link
          href={sellHref}
          prefetch={false}
          aria-current={active("sell") ? "page" : undefined}
          aria-label="განცხადების დამატება"
          data-mobile-sell
          className="relative flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-bold text-brand"
        >
          <span data-mobile-sell-icon className={`flex h-9 w-12 items-center justify-center rounded-xl text-brand transition-colors ${active("sell") ? "bg-accent-hover" : "bg-accent"}`}>
            <Icon name="sell" />
          </span>
          <span data-mobile-nav-label>გაყიდე</span>
        </Link>

        <Link href={messagesHref} prefetch={userState.signedIn ? false : undefined} data-mobile-nav-item aria-current={active("messages") ? "page" : undefined} className={itemClass("messages")}>
          <span data-mobile-nav-pill className={pillClass("messages")}>
            <Icon name="messages" />
            {userState.signedIn && unreadChats > 0 ? (
              <span className="absolute right-1 -top-1.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[9px] font-black leading-none text-white ring-2 ring-white">
                {unreadChats > 99 ? "99+" : unreadChats}
              </span>
            ) : null}
          </span>
          <span data-mobile-nav-label>ჩათი</span>
        </Link>

        <Link href={profileHref} prefetch={userState.signedIn ? false : undefined} data-mobile-nav-item aria-current={active("profile") ? "page" : undefined} className={itemClass("profile")}>
          <span data-mobile-nav-pill className={pillClass("profile")}>
            <Icon name="profile" />
          </span>
          <span data-mobile-nav-label>პროფილი</span>
        </Link>
      </div>
    </nav>
  )
}
