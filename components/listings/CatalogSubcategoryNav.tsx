import Link from "next/link"
import { catalogCategoryHref, getCatalogSubcategories, INDEXABLE_CATALOG_CATEGORIES, isCosmeticsSubcategory, subcategoryPath, type CatalogSubcategory } from "@/lib/catalog-urls"

type Card = { href: string; label: string; active: boolean }

/**
 * Compact sub-category cards under the category title and above the listings.
 * Server-rendered plain links (crawlable, no client JS). Never shows listing counts.
 * Mobile: one swipeable row of 44px-tall chips, so the first products stay visible.
 * Desktop: a single wrapping row.
 */
export default function CatalogSubcategoryNav({ parent = "perfume", active }: { parent?: string; active: CatalogSubcategory | null }) {
  // Perfume pages list the perfume audiences plus a "კოსმეტიკა" entry;
  // cosmetics pages list the cosmetics types. Both start with a link back up.
  const all = getCatalogSubcategories(parent)
  const cosmeticsMode = isCosmeticsSubcategory(active)
  const items = all.filter((item) =>
    cosmeticsMode ? isCosmeticsSubcategory(item) : !isCosmeticsSubcategory(item) || item.slug === "cosmetics",
  )
  const cards: Card[] = [
    { href: catalogCategoryHref(parent), label: cosmeticsMode ? "← პარფიუმერია" : "ყველა", active: !active },
    ...items.map((item) => ({
      href: subcategoryPath(item),
      label: cosmeticsMode && item.slug === "cosmetics" ? "ყველა კოსმეტიკა" : item.label,
      active: active?.slug === item.slug,
    })),
  ]
  const parentLabel = cosmeticsMode ? "კოსმეტიკა" : INDEXABLE_CATALOG_CATEGORIES.find((item) => item.value === parent)?.label ?? "კატალოგი"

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
      </ul>
    </nav>
  )
}
