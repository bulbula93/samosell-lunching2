import { isSantaHatSeason } from "@/lib/seasonal"
import Image from "next/image"
import Link from "next/link"
import HeroListingCarousel from "@/components/home/HeroListingCarousel"
import type { HeroListingItem } from "@/components/home/HeroListingCarousel"
import { ka } from "@/lib/i18n/ka"
import type { CatalogListing } from "@/types/marketplace"

export default function HomeSearchHeroSection({ featuredItems }: { featuredItems: CatalogListing[] }) {
  const festive = isSantaHatSeason()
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
    <section className="bg-white px-3 pt-2 sm:px-4 sm:pb-1 sm:pt-4">
      <div className="ui-container !px-0">
        <div
          className={`relative overflow-hidden rounded-[24px] border sm:rounded-[30px] ${festive
            ? "border-[#d4e5da] bg-[linear-gradient(105deg,#fffbef_20%,#e9f6ed_56%,#b4ded5)]"
            : "border-[#e8ded3] bg-[#ecccb8]"}`}
        >
          {festive ? (
            <Image
              src="/brand/new-year.svg"
              alt=""
              width={500}
              height={400}
              unoptimized
              loading="eager"
              className={`pointer-events-none absolute right-0 top-0 w-[39%] max-w-[208px] sm:h-full sm:w-[44%] sm:max-w-none sm:object-contain sm:object-top ${hasCarousel ? "lg:hidden" : "xl:right-[2%]"}`}
            />
          ) : (
            <>
              <Image
                src="/brand/samosell-hero-bg.jpg"
                alt=""
                aria-hidden="true"
                width={1600}
                height={900}
                sizes="(max-width: 639px) min(68vw, 230px), (max-width: 1199px) 64vw, 768px"
                loading="eager"
                fetchPriority={hasCarousel ? "auto" : "high"}
                className="pointer-events-none absolute right-0 top-0 h-auto max-h-full w-[min(68%,230px)] select-none sm:bottom-0 sm:top-auto sm:w-auto sm:max-w-[64%]"
                style={{
                  maskImage: "linear-gradient(to right, transparent 0%, #000 22%), linear-gradient(to bottom, transparent 0%, #000 14%)",
                  WebkitMaskImage: "linear-gradient(to right, transparent 0%, #000 22%), linear-gradient(to bottom, transparent 0%, #000 14%)",
                  maskComposite: "intersect",
                  WebkitMaskComposite: "source-in",
                }}
              />
              <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,rgba(255,251,246,0.98)_0%,rgba(255,251,246,0.88)_60%,transparent_77%)] sm:bg-[linear-gradient(90deg,rgba(255,251,246,0.95)_0%,rgba(255,251,246,0.78)_34%,rgba(255,251,246,0.06)_56%,rgba(255,251,246,0.00)_100%)]" />

              <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(transparent_min(18vw,72px),#fffbf6_min(33vw,118px))] sm:hidden" />
            </>
          )}
          <div className={`relative grid items-center gap-4 px-4 pt-4 sm:gap-6 sm:px-9 sm:py-7 lg:gap-10 lg:px-12 lg:py-7 ${hasCarousel ? "pb-10 sm:min-h-[280px] lg:grid-cols-[0.82fr_1.18fr]" : "pb-1 sm:min-h-[240px] lg:grid-cols-1"}`}>
            <div className="relative z-10 max-w-2xl">
              {festive && (
                <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[#a62234] px-3 py-1 text-[11px] font-bold text-white max-[360px]:gap-1 max-[360px]:px-2 max-[360px]:text-[10px] sm:gap-2 sm:px-4 sm:text-sm">
                  <span aria-hidden="true" className="text-[#ffdf89]">✦</span>
                  გილოცავთ ახალ წელს!
                  <span aria-hidden="true" className="text-[#ffdf89]">✦</span>
                </p>
              )}
              <p className="mb-2 max-w-[62%] text-xs font-bold leading-4 text-brand sm:leading-5 sm:tracking-wide lg:max-w-full">
                {ka.home.eyebrow}
              </p>
              <h1 className="max-w-[62%] text-balance text-[clamp(1.05rem,5vw,1.5rem)] font-bold leading-tight tracking-[-0.03em] text-brand sm:text-[clamp(1.75rem,3vw,2.7rem)] lg:max-w-full">
                {ka.home.title}
              </h1>
              <div className={`mt-3 max-w-xl text-[13px] leading-5 text-text-soft sm:max-w-[62%] sm:text-base sm:leading-6 ${festive && !hasCarousel ? "lg:max-w-[76%] xl:max-w-xl" : "lg:max-w-xl"}`}>
                <p>
                  ახალი და მეორადი ტანსაცმლის ქართული ონლაინ პლატფორმა — <strong className="text-brand">0% საკომისიო გაყიდვაზე</strong>
                </p>
                <p className="mt-1 text-xs font-semibold sm:text-sm">
                  პირდაპირი კავშირი მყიდველთან და გამყიდველთან
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 sm:mt-5 sm:gap-x-5">
                <Link href="/catalog" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-6 text-sm font-bold text-white transition hover:bg-brand-hover sm:px-12 sm:text-base">
                  იყიდე
                </Link>
                <Link href="/login?next=%2Fdashboard%2Flistings%2Fnew" prefetch={false} className="inline-flex min-h-11 items-center text-xs font-bold text-brand underline-offset-4 hover:underline sm:text-sm">
                  დაამატე ნივთი
                </Link>
              </div>
              <Link href="/sell" className="mt-1 inline-flex min-h-9 items-center text-xs font-bold text-brand underline underline-offset-4 sm:text-sm">
                როგორ მუშაობს?
              </Link>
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
