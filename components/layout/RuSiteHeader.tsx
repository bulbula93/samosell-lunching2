import Link from "next/link"

/**
 * Static Russian header for /ru. The marketplace header is personalised and
 * client-hydrated with Georgian chrome; this one reads no session, so /ru stays
 * fully static (CDN) and Russian end to end. Links lead into the Georgian app.
 */
const RU_NAV = [
  { href: "/catalog/women", label: "Женщинам" },
  { href: "/catalog/men", label: "Мужчинам" },
  { href: "/catalog/kids", label: "Детям" },
  { href: "/catalog/footwear", label: "Обувь" },
  { href: "/catalog/bags", label: "Сумки" },
  { href: "/catalog/vintage", label: "Винтаж" },
  { href: "/catalog/accessories", label: "Аксессуары" },
  { href: "/catalog/perfume", label: "Парфюм" },
  { href: "/stores", label: "Магазины" },
] as const

const SELL_HREF = "/login?next=%2Fdashboard%2Flistings%2Fnew"

export default function RuSiteHeader() {
  return (
    <header lang="ru" className="sticky top-0 z-50 border-b border-line bg-white/95">
      <div className="ui-container flex min-h-[60px] items-center gap-1.5 py-2 sm:min-h-[72px] sm:gap-3 sm:py-3 lg:gap-5">
        <Link href="/ru" aria-label="SamoSell — главная страница на русском" className="inline-flex min-h-11 shrink-0 items-center">
          <img src="/brand/samosell-header-logo.svg" alt="Samo$ell" width={164} height={50} className="h-[30px] w-auto sm:h-[42px]" />
        </Link>

        <form action="/catalog" method="get" role="search" className="hidden min-w-0 flex-1 md:flex">
          <label htmlFor="ru-header-search" className="sr-only">Поиск</label>
          <input
            id="ru-header-search"
            name="q"
            type="search"
            placeholder="Найти вещь, бренд или категорию"
            className="h-11 min-w-0 flex-1 rounded-l-full border border-line bg-bg px-4 text-sm outline-none focus:border-brand"
          />
          <button type="submit" className="h-11 shrink-0 rounded-r-full bg-accent px-5 text-sm font-black text-brand">Найти</button>
        </form>

        <nav aria-label="Действия" className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link href={SELL_HREF} prefetch={false} className="inline-flex h-11 items-center rounded-full border border-brand-hover bg-brand px-3 text-xs sm:px-4 font-black text-white hover:bg-brand-hover sm:text-sm">
            Продать
          </Link>
          <Link href="/catalog" className="hidden h-11 items-center rounded-full border border-accent/65 bg-accent-soft px-3 text-xs min-[360px]:inline-flex sm:px-4 font-black text-brand hover:bg-[#ffe9d1] sm:text-sm">
            Купить
          </Link>
          <Link href="/login" prefetch={false} className="hidden h-11 items-center rounded-full px-3 text-sm font-semibold text-text hover:bg-brand-soft sm:inline-flex">
            Войти
          </Link>
          <Link href="/" hrefLang="ka" lang="ka" aria-label="ქართული ვერსია" className="inline-flex h-11 items-center rounded-full border border-line px-2.5 text-xs font-black text-text hover:bg-brand-soft">
            ქარ
          </Link>
        </nav>
      </div>

      <form action="/catalog" method="get" role="search" className="ui-container flex pb-2 md:hidden">
        <label htmlFor="ru-header-search-mobile" className="sr-only">Поиск</label>
        <input
          id="ru-header-search-mobile"
          name="q"
          type="search"
          placeholder="Найти вещь или бренд"
          className="h-10 min-w-0 flex-1 rounded-l-full border border-line bg-bg px-4 text-sm outline-none focus:border-brand"
        />
        <button type="submit" className="h-10 shrink-0 rounded-r-full bg-accent px-4 text-sm font-black text-brand">Найти</button>
      </form>

      <nav aria-label="Категории" className="ui-container flex gap-1 overflow-x-auto pb-2 text-sm [scrollbar-width:none]">
        {RU_NAV.map((item) => (
          <Link key={item.href} href={item.href} prefetch={false} className="inline-flex min-h-10 shrink-0 items-center rounded-full px-3 font-semibold text-text hover:bg-brand-soft">
            {item.label}
          </Link>
        ))}
      </nav>
    </header>
  )
}
