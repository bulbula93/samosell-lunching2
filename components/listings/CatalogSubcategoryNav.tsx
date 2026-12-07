import Link from "next/link"
import { getCatalogSubcategories, subcategoryPath, type CatalogSubcategory } from "@/lib/catalog-urls"

type Card = { href: string; label: string; active: boolean }

/**
 * Compact sub-category cards under the category title and above the listings.
 * Server-rendered plain links (crawlable, no client JS). Never shows listing counts.
 * Mobile: one swipeable row of 44px-tall chips, so the first products stay visible.
 * Desktop: a single wrapping row.
 */
export default function CatalogSubcategoryNav({
  parent,
  parentLabel,
  active,
  related,
}: {
  parent: "perfume" | "cosmetics"
  parentLabel: string
  active: CatalogSubcategory | null
  related?: { href: string; label: string }
}) {
  const cards: Card[] = [
    { href: `/catalog/${parent}`, label: parentLabel, active: !active },
    ...getCatalogSubcategories(parent).map((item) => ({
      href: subcategoryPath(item),
      label: item.label,
      active: active?.slug === item.slug,
    })),
  ]

  return (
    <nav aria-label={`${parentLabel} — ქვეკატეგორიები`} className="mt-4">
      <ul className="flex snap-x scroll-px-0 gap-2 overflow-x-auto pb-1 [scrollbar-width:none] sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
        {cards.map((card) => (
          <li key={card.href} className="shrink-0 snap-start">
            <Link
              href={card.href}
              aria-current={card.active ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-2xl border px-4 py-2 text-sm font-semibold transition ${
                card.active
                  ? "border-brand bg-brand text-white shadow-[0_5px_14px_rgba(7,90,83,0.18)]"
                  : "border-line bg-white text-text hover:border-brand/35 hover:bg-brand-soft/45 hover:text-brand"
              }`}
            >
              {card.label}
            </Link>
          </li>
        ))}
        {related ? (
          <li className="shrink-0 snap-start">
            <Link
              href={related.href}
              className="inline-flex min-h-11 items-center rounded-2xl border border-dashed border-accent bg-accent-soft px-4 py-2 text-sm font-semibold text-[#b75217] transition hover:border-accent-hover"
            >
              ასევე ნახე: {related.label} →
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  )
}
