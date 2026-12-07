"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import SignOutButton from "@/components/dashboard/SignOutButton"
import MarketplaceSearch from "@/components/layout/MarketplaceSearch"
import { ka } from "@/lib/i18n/ka"

export type MarketplaceNavItem = {
  label: string
  href: string
}

export type MarketplaceUserState = {
  userId?: string | null
  signedIn: boolean
  profileLabel: string
  profileImage: string | null
  isAdmin: boolean
  unreadNotifications: number
  unreadChats?: number
}

export default function MobileNavigation({
  items,
  userState,
}: {
  items: MarketplaceNavItem[]
  userState: MarketplaceUserState
}) {
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const closeButtonRef = useRef<HTMLButtonElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return

    const trigger = triggerRef.current
    const previousOverflow = document.body.style.overflow
    const bottomNavigation = document.getElementById("mobile-bottom-navigation")
    const previousBottomNavVisibility = bottomNavigation?.style.visibility ?? ""
    const previousBottomNavPointerEvents = bottomNavigation?.style.pointerEvents ?? ""

    document.body.style.overflow = "hidden"
    if (bottomNavigation) {
      bottomNavigation.style.visibility = "hidden"
      bottomNavigation.style.pointerEvents = "none"
    }
    closeButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        setOpen(false)
        return
      }

      if (event.key !== "Tab" || !dialogRef.current) return
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      if (bottomNavigation) {
        bottomNavigation.style.visibility = previousBottomNavVisibility
        bottomNavigation.style.pointerEvents = previousBottomNavPointerEvents
      }
      document.removeEventListener("keydown", handleKeyDown)
      trigger?.focus()
    }
  }, [open])

  return (
    <div className="lg:hidden">
      <button
        ref={triggerRef}
        type="button"
        aria-label={ka.nav.menu}
        aria-expanded={open}
        aria-controls="mobile-marketplace-menu"
        onClick={() => setOpen(true)}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-white text-xl font-bold text-text transition hover:border-brand/40 hover:bg-brand-soft/40"
      >
        ☰
        {userState.signedIn && userState.unreadNotifications > 0 ? (
          <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-black leading-none text-white">
            {userState.unreadNotifications > 99 ? "99+" : userState.unreadNotifications}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="fixed inset-0 z-[80]">
          <button
            type="button"
            aria-label={ka.nav.closeMenu}
            className="samosell-menu-backdrop absolute inset-0 bg-text/40 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          />
          <div
            ref={dialogRef}
            id="mobile-marketplace-menu"
            role="dialog"
            aria-modal="true"
            aria-label="მობილური ნავიგაცია"
            className="samosell-menu-drawer absolute inset-y-0 left-0 flex h-[100dvh] w-[min(86vw,360px)] flex-col overflow-y-auto overscroll-contain rounded-r-[28px] bg-white shadow-[24px_0_60px_rgba(7,63,59,0.18)]"
          >
            <div
              className="sticky top-0 z-20 flex items-center justify-between bg-white/95 px-5 pb-3 backdrop-blur"
              style={{ paddingTop: "calc(1rem + env(safe-area-inset-top))" }}
            >
              <Link
                href="/"
                onClick={() => setOpen(false)}
                aria-label="SAMOSELL-ის მთავარ გვერდზე დაბრუნება"
                className="inline-flex min-h-11 items-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- same static SVG logo as the header */}
                <img src="/brand/samosell-header-logo.svg" alt="Samo$ell" width={164} height={50} className="h-[34px] w-auto" />
              </Link>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label={ka.nav.closeMenu}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface-alt text-text transition hover:bg-brand-soft"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <div className="px-5 pb-4 pt-1">
              <MarketplaceSearch compact id="mobile-menu-marketplace-search" />
            </div>

            <nav aria-label="მობილური კატეგორიები" className="border-t border-line/70 px-3 py-3">
              <Link
                href="/catalog"
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center justify-between rounded-2xl bg-brand-soft/60 px-4 text-base font-black text-brand transition hover:bg-brand-soft"
              >
                <span>{ka.nav.catalog}</span>
                <span aria-hidden="true" className="text-lg">→</span>
              </Link>
              <p className="px-4 pb-1 pt-4 text-[11px] font-black uppercase tracking-[0.14em] text-text-soft">კატეგორიები</p>
              {items.map((item) => {
                const isPerfume = item.href === "/catalog/perfume"
                return (
                  <Link
                    key={`${item.label}-${item.href}`}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={`flex min-h-12 items-center justify-between rounded-2xl px-4 text-[15px] font-semibold transition ${
                      isPerfume
                        ? "text-[#b95a20] hover:bg-[#fff4ec]"
                        : "text-text hover:bg-brand-soft/60 hover:text-brand"
                    }`}
                  >
                    {isPerfume ? (
                      <span className="inline-flex items-center gap-2">
                        <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center text-[#e8894a]">
                          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M7 15c1.2-2.7 2.7-4.7 5-6.1" />
                            <path d="M11.5 5.5c1.8.2 3.6 1.1 5 2.5" />
                            <path d="M15.7 4.7 18 3.5M17.1 8.1l2.7-.1M15.7 11.2l2 1.5" />
                            <path d="M6.2 15.7c-1.7 1.1-2.5 2.2-2.2 3.1.4 1.1 2.6 1.2 5 .2 2.5-1 4-2.5 3.6-3.5-.3-.8-1.6-1-3.2-.7" />
                          </svg>
                        </span>
                        <span>{item.label}</span>
                      </span>
                    ) : <span>{item.label}</span>}
                    <span aria-hidden="true" className="text-lg text-text-soft/60">›</span>
                  </Link>
                )
              })}
            </nav>

            <div
              className="mt-auto space-y-3 border-t border-line/70 bg-[#fafbfa] p-5"
              style={{ paddingBottom: "calc(1.25rem + env(safe-area-inset-bottom))" }}
            >
              <Link prefetch={false} href="/dashboard/listings/new" onClick={() => setOpen(false)} className="ui-btn-primary w-full">
                {ka.nav.sell}
              </Link>
              {userState.signedIn ? (
                <div className="grid grid-cols-2 gap-3">
                  <Link
                    prefetch={false}
                    href="/dashboard/listings"
                    onClick={() => setOpen(false)}
                    className="ui-btn-secondary col-span-2 justify-center"
                  >
                    ჩემი განცხადებები
                  </Link>
                  <Link prefetch={false} href="/dashboard/notifications" onClick={() => setOpen(false)} className="ui-btn-secondary col-span-2 justify-between">
                    <span>შეტყობინებები</span>
                    {userState.unreadNotifications > 0 ? (
                      <span className="rounded-full bg-brand px-2 py-1 text-xs font-black text-white">
                        {userState.unreadNotifications > 99 ? "99+" : userState.unreadNotifications}
                      </span>
                    ) : null}
                  </Link>
                  <Link prefetch={false} href="/dashboard/saved-searches" onClick={() => setOpen(false)} className="ui-btn-secondary col-span-2">
                    შენახული ძებნები
                  </Link>
                  <Link prefetch={false} href="/dashboard/chats" onClick={() => setOpen(false)} className="ui-btn-secondary">
                    {ka.nav.messages}
                  </Link>
                  <Link prefetch={false} href="/dashboard/favorites" onClick={() => setOpen(false)} className="ui-btn-secondary">
                    {ka.nav.favorites}
                  </Link>
                  <Link prefetch={false} href="/dashboard/orders" onClick={() => setOpen(false)} className="ui-btn-secondary">
                    შეკვეთები
                  </Link>
                  <Link prefetch={false} href="/dashboard/profile" onClick={() => setOpen(false)} className="ui-btn-secondary col-span-2">
                    {userState.profileLabel}
                  </Link>
                  <Link prefetch={false} href="/dashboard/billing" onClick={() => setOpen(false)} className="ui-btn-secondary">
                    VIP განთავსება
                  </Link>
                  <Link prefetch={false} href="/dashboard/reports" onClick={() => setOpen(false)} className="ui-btn-secondary">
                    რეპორტები
                  </Link>
                  {userState.isAdmin ? (
                    <Link prefetch={false} href="/admin" onClick={() => setOpen(false)} className="ui-btn-secondary col-span-2">
                      ადმინისტრირება
                    </Link>
                  ) : null}
                  <SignOutButton className="ui-btn-secondary col-span-2 w-full" />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <Link href="/login" onClick={() => setOpen(false)} className="ui-btn-secondary">
                    {ka.nav.login}
                  </Link>
                  <Link href="/register" onClick={() => setOpen(false)} className="ui-btn-secondary">
                    {ka.nav.register}
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
