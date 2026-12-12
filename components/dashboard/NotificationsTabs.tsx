import Link from "next/link"

const TABS = [
  { key: "notifications", href: "/dashboard/notifications", label: "შეტყობინებები" },
  { key: "saved-searches", href: "/dashboard/saved-searches", label: "შენახული ძებნები" },
] as const

/** Notifications and saved-search alerts share one menu entry; this switches between them. */
export default function NotificationsTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="შეტყობინებების განყოფილებები" className="mb-5 inline-flex rounded-2xl border border-line bg-white p-1">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          prefetch={false}
          href={tab.href}
          aria-current={tab.key === active ? "page" : undefined}
          className={tab.key === active
            ? "rounded-xl bg-brand px-4 py-2 text-sm font-bold text-white"
            : "rounded-xl px-4 py-2 text-sm font-semibold text-text-soft transition hover:bg-brand-soft hover:text-brand"}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
