import Link from "next/link"
import type { MarketplaceNavItem } from "@/components/layout/MobileNavigation"

const icons: Record<string, string> = {
  "/catalog/women": "M9 6a3 3 0 1 1 4 2.83L12 9.5V11L2 17v2h20v-2l-10-6",
  "/catalog/men": "M8 3a4 4 0 0 0 8 0l6 3-2 5-3-1v11H7V10l-3 1-2-5z",
  "/catalog/kids": "M5 9a3 3 0 1 1 4-4q3-1 6 0a3 3 0 1 1 4 4 8 8 0 1 1-14 0ZM9 11v.4m6-.4v.4M10 15q2 2 4 0",
  "/catalog/footwear": "M3 8q3 2 6-2l5 5q2 2 6 2l2 2v4H2v-7zM2 16h20M10 11l2-2m1 4 2-2",
  "/catalog/bags": "M5 8h14l2 13H3zM9 10V6a3 3 0 0 1 6 0v4",
  "/catalog/accessories": "M2 12l2-6h3m15 6-2-6h-3M2 12h8v2a4 4 0 0 1-8 0zm12 0h8v2a4 4 0 0 1-8 0zm-4 1h4",
  "/catalog/vintage": "M4 6h16v15H4zM8 6V3h8v3M8 6v15m8-15v15",
  "/catalog/perfume": "M9 3h6v4H9zM8 7h8v3H8zM5 10h14v11H5zM10 15h4",
  "/stores": "M3 10l2-7h14l2 7q-3 4-6 0-3 4-6 0-3 4-6 0Zm2 2v9h14v-9M10 21v-6h4v6",
}

export default function MarketplaceCategories({
  items,
  activeHref,
  desktopOnly = false,
}: {
  items: MarketplaceNavItem[]
  activeHref?: string
  desktopOnly?: boolean
}) {
  if (!items.length) return null
  return (
    <nav aria-label="კატეგორიები" className={`bg-white lg:border-b lg:border-line ${desktopOnly ? "hidden lg:block" : ""}`}>
      <div className="ui-container flex gap-2 overflow-x-auto py-1 [scrollbar-width:none] lg:justify-evenly lg:gap-1">
        {items.map(({ href, label }) => (
          <Link key={href} href={href} prefetch={false}
            aria-current={href === activeHref ? "page" : undefined}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-line px-3 text-xs font-bold text-brand transition-colors aria-[current=page]:bg-brand-soft hover:bg-accent-soft focus-visible:outline-offset-[-3px] lg:rounded-none lg:border-0 lg:px-2 lg:text-sm">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d={icons[href] ?? "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"} />
            </svg>
            {label}
          </Link>
        ))}
      </div>
    </nav>
  )
}
