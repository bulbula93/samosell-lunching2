import type { Metadata } from "next"
import Link from "next/link"
import SiteHeader from "@/components/layout/SiteHeader"
import { isReadOnlyPreview } from "@/lib/preview-read-only"
import { STORE_SETUP_PATH } from "@/lib/store-onboarding"
import { buildPageMetadata } from "@/lib/page-metadata"

export const metadata: Metadata = buildPageMetadata({
  title: "გახსენი მაღაზია — SamoSell Shops",
  description: "შექმენი მაღაზიის ვიტრინა SamoSell-ზე და განათავსე განცხადებები საკომისიოს გარეშე.",
  path: "/for-stores",
})

const advantages = [
  { title: "საკუთარი ვიტრინა", description: "ლოგო, ბანერი და ყველა შენი ნივთი ერთ გვერდზე" },
  { title: "მეტი მყიდველი", description: "შენი ნივთები საერთო კატალოგშიც გამოჩნდება" },
  { title: "პირდაპირი კონტაქტი", description: "მყიდველი პირდაპირ ჩათში მოგწერს" },
] as const

export default function ForStoresPage() {
  const isPreview = isReadOnlyPreview()
  const ctaHref = isPreview ? "/stores/showcase" : `/register?next=${encodeURIComponent(STORE_SETUP_PATH)}`

  return (
    <>
      <SiteHeader />
      <main className="min-h-screen bg-bg text-text">
        <div className="ui-container py-12 sm:py-20">
          <section className="mx-auto max-w-2xl text-center">
            <h1 className="text-balance text-[clamp(2.25rem,5vw,3.75rem)] font-normal leading-[1.1] tracking-[-0.03em] text-[#172321]">
              შენი მაღაზიის <span className="text-[#b37f65]">ონლაინ</span> სივრცე
            </h1>
            <p className="mx-auto mt-5 max-w-lg text-base leading-8 text-text-soft sm:text-lg">
              გახსენი უფასო ვიტრინა SamoSell-ზე, დაამატე ნივთები და გაყიდე საკომისიოს გარეშე
            </p>
          </section>

          <section aria-label="რატომ SamoSell" className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-3">
            {advantages.map((advantage) => (
              <article key={advantage.title} className="rounded-3xl border border-line bg-white p-6 text-center shadow-[0_10px_30px_rgba(7,63,59,0.05)]">
                <h2 className="text-xl font-semibold">{advantage.title}</h2>
                <p className="mt-2 text-sm leading-7 text-[#687369]">{advantage.description}</p>
              </article>
            ))}
          </section>

          <section className="mt-12 text-center">
            <Link href={ctaHref} className="inline-flex min-h-14 items-center justify-center rounded-2xl bg-brand px-8 text-base font-black text-white transition hover:bg-brand-hover">
              {isPreview ? "ნახე ვიტრინის დემო" : "შექმენი შენი მაღაზია"}
            </Link>
            {isPreview ? <p className="mt-4 text-xs text-[#817e75]">სატესტო რეჟიმი — რეგისტრაცია გამორთულია</p> : null}
          </section>
        </div>
      </main>
    </>
  )
}
