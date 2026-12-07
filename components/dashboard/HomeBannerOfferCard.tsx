/**
 * Seller-facing offer for the homepage banner package. It used to be shown to
 * every visitor on the homepage when no paid banner was active; sellers now see
 * it next to their own listings. Prices, checkout and campaigns are unchanged —
 * the package is bought from each listing's promote page.
 */
export default function HomeBannerOfferCard() {
  return (
    <section
      aria-labelledby="home-banner-offer-heading"
      className="relative mt-7 overflow-hidden rounded-3xl border border-brand/15 bg-[#073f3b] bg-cover bg-center px-5 py-6 text-white shadow-[0_18px_50px_rgba(7,63,59,0.12)] sm:px-8"
      style={{ backgroundImage: "url('/brand/samosell-promo-bg.jpg')" }}
    >
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,63,58,0.96)_0%,rgba(5,63,58,0.88)_55%,rgba(5,63,58,0.45)_100%)]" />
      <div className="relative z-10 max-w-2xl">
        <p className="text-xs font-black uppercase tracking-[0.2em] text-[#9EE3DA]">მთავარი გვერდის ბანერი</p>
        <h2 id="home-banner-offer-heading" className="mt-2 text-xl font-black tracking-[-0.02em] sm:text-2xl">
          გამოაჩინე განცხადება დიდ სარეკლამო სივრცეში
        </h2>
        <p className="mt-2 text-sm leading-6 text-white/80">
          ბანერის პაკეტი განცხადებას 7 დღით ათავსებს მთავარ გვერდზე დიდ ვიზუალურ ბლოკში და პირდაპირ აკავშირებს მის დეტალურ გვერდთან.
          აირჩიე ქვემოთ აქტიური განცხადება და გახსენი „★ გახადე VIP“ — ბანერის პაკეტი იქ არის.
        </p>
      </div>
    </section>
  )
}
