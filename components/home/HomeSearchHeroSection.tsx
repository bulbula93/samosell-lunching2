import Image from "next/image"
import Link from "next/link"
import HeroListingCarousel from "@/components/home/HeroListingCarousel"
import type { HeroListingItem } from "@/components/home/HeroListingCarousel"
import { ka } from "@/lib/i18n/ka"
import type { CatalogListing } from "@/types/marketplace"

export default function HomeSearchHeroSection({ featuredItems }: { featuredItems: CatalogListing[] }) {
  const activeVipMaxItems = featuredItems
    .filter((item) => item.is_featured && item.is_promoted && item.is_vip)
    .slice(0, 8)

  const carouselItems: HeroListingItem[] = activeVipMaxItems.map((item) => ({
    id: item.id,
    vip_until: item.vip_until,
    promoted_until: item.promoted_until,
    featured_until: item.featured_until,
    slug: item.slug,
    title: item.title,
    cover_image_url: item.cover_image_url,
    price: item.price,
    currency: item.currency,
    sale_type: item.sale_type,
    brand_name: item.brand_name,
    category_name: item.category_name,
  }))

  const hasCarousel = carouselItems.length > 0

  return (
    <section className="bg-white px-3 pt-2 sm:px-4 sm:pb-6 sm:pt-4">
      <div className="ui-container !px-0">
        <div
          className="relative overflow-hidden rounded-[24px] border sm:rounded-[30px] border-[#e8ded3] bg-[#ecccb8] shadow-[0_18px_60px_rgba(7,63,59,0.08)]"
        >
          <Image
            src="/brand/samosell-hero-bg.jpg"
            alt=""
            aria-hidden="true"
            width={1600}
            height={900}
            sizes="(max-width: 639px) min(68vw, 260px), (max-width: 1199px) 64vw, 768px"
            loading="eager"
            fetchPriority={hasCarousel ? "auto" : "high"}
            className="pointer-events-none absolute right-0 top-0 h-auto max-h-full w-[min(68%,260px)] select-none sm:bottom-0 sm:top-auto sm:w-auto sm:max-w-[64%]"
            style={{
              maskImage: "linear-gradient(to right, transparent 0%, #000 22%), linear-gradient(to bottom, transparent 0%, #000 14%)",
              WebkitMaskImage: "linear-gradient(to right, transparent 0%, #000 22%), linear-gradient(to bottom, transparent 0%, #000 14%)",
              maskComposite: "intersect",
              WebkitMaskComposite: "source-in",
            }}
          />
          <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,rgba(255,251,246,0.98)_0%,rgba(255,251,246,0.88)_60%,transparent_77%)] sm:bg-[linear-gradient(90deg,rgba(255,251,246,0.95)_0%,rgba(255,251,246,0.78)_34%,rgba(255,251,246,0.06)_56%,rgba(255,251,246,0.00)_100%)]" />

          <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(transparent_min(23vw,95px),#fffbf6_min(38vw,145px))] sm:hidden" />
          <div className={`relative grid items-center gap-4 px-4 pt-3 sm:gap-6 sm:px-9 sm:py-7 lg:gap-10 lg:px-12 lg:py-7 ${hasCarousel ? "pb-10 sm:min-h-[280px] lg:grid-cols-[0.82fr_1.18fr]" : "pb-1 sm:min-h-[220px] lg:grid-cols-1"}`}>
            <div className="relative z-10 max-w-2xl">
              <p className="hidden text-xs font-black uppercase tracking-[0.22em] text-brand sm:block">{ka.home.eyebrow}</p>
              <h1 className={`max-w-[68%] text-balance text-[clamp(1.05rem,5vw,1.45rem)] font-normal leading-[1.15] tracking-[-0.03em] text-[#172321] sm:mt-3 ${hasCarousel ? "sm:max-w-[16ch]" : "sm:max-w-[26ch]"} sm:text-[clamp(1.9rem,3.1vw,2.8rem)] sm:leading-[1.08] sm:tracking-[-0.04em]`}>
                {ka.home.title}
              </h1>
              <div className="mt-2 max-w-xl sm:mt-4">
                <p className="text-[13px] font-semibold leading-5 text-brand sm:text-base sm:leading-7">
                  0% საკომისიო გაყიდვაზე.
                </p>
                <p className="hidden text-sm text-text-soft lg:block">
                  პირდაპირი კავშირი მყიდველთან და გამყიდველთან
                </p>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:mt-5 sm:flex sm:flex-wrap sm:gap-3">
                <Link
                  href="/catalog"
                  className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-brand/15 bg-white/85 px-6 text-sm font-black text-brand transition hover:border-brand/30 hover:bg-white"
                >
                  იყიდე
                </Link>
                <Link href="/login?next=%2Fdashboard%2Flistings%2Fnew" prefetch={false} className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-brand px-2 sm:px-6 text-sm font-black text-white transition hover:bg-brand-hover">დაამატე ნივთი</Link>
              </div>
              <p className="text-center text-xs sm:text-left sm:text-sm">
                <Link href="/sell" className="inline-flex min-h-9 items-center font-bold text-brand underline underline-offset-4">როგორ მუშაობს?</Link>
              </p>

            </div>

            {carouselItems.length > 0 ? <div className="relative z-10 mx-auto h-[300px] w-full max-w-[760px] sm:h-[330px] lg:h-[330px]">
              <HeroListingCarousel items={carouselItems} />
            </div> : null}
          </div>
        </div>
      </div>
    </section>
  )
}
