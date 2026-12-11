import Link from "next/link"
import SmartImage from "@/components/shared/SmartImage"
import UiPageHeader from "@/components/shared/UiPageHeader"
import { notFound, redirect } from "next/navigation"
import { claimFirstFreeVipAction, createBoostOrderAction, refreshBoostOrderStatusAction } from "@/app/dashboard/boosts/actions"
import {
  activePromotionEndsAt,
  boostProductBenefits,
  boostProductCta,
  boostProductName,
  boostStatusLabel,
  buildSuggestedBoostReference,
  formatDateOnly,
  isFirstFreeVipEnabled,
  paymentMethodLabel,
  placementLabel,
  promotionStateFromListing,
} from "@/lib/boosts"
import { reconcileExpiredBoostOrders } from "@/lib/boost-reconciliation"
import { getBoostPaymentConfig } from "@/lib/boost-payment-config"
import { createClient } from "@/lib/supabase/server"
import { listingStatusLabel } from "@/lib/listings"
import { tbcProviderStatusLabel } from "@/lib/tbc"
import ModerationSubmitButton from "@/components/moderation/ModerationSubmitButton"
import BoostCheckoutRecovery from "@/components/payments/BoostCheckoutRecovery"
import type { BoostOrder, BoostProduct } from "@/types/boost"
import type { CatalogListing } from "@/types/marketplace"
import BoostPreviewDialog from "@/components/dashboard/BoostPreviewDialog"
import BoostPlacementPreview from "@/components/dashboard/BoostPlacementPreview"

type PromoteBoostOrderRow = Omit<BoostOrder, "product_name" | "placement" | "duration_days"> & {
  listing_boost_products?: { name?: string | null; placement?: string | null; duration_days?: number | null } | null
}

type FlashTone = "success" | "pending" | "error"

function flashTone(value?: string): FlashTone {
  switch (value) {
    case "tbc_sync_active":
    case "free_vip_activated":
      return "success"
    case "requested":
    case "already_requested":
    case "tbc_sync_pending":
      return "pending"
    default:
      return "error"
  }
}

const FLASH_TONE_CLASSES: Record<FlashTone, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  pending: "border-amber-200 bg-amber-50 text-amber-900",
  error: "border-red-200 bg-red-50 text-red-800",
}

function flashLabel(value?: string) {
  switch (value) {
    case "requested":
      return "გაძლიერების მოთხოვნა შეიქმნა. გადახდისა და აქტივაციის სტატუსს გადახდების გვერდზე ნახავ."
    case "already_requested":
      return "ამ პაკეტზე უკვე გაქვს დაუსრულებელი მოთხოვნა. ქვემოთ, ისტორიაში, გააგრძელე მისი გადახდა."
    case "missing":
      return "შეავსე აუცილებელი ველები."
    case "not_found":
      return "განცხადება ან პაკეტი ვერ მოიძებნა."
    case "bad_product":
      return "პაკეტის კონფიგურაცია არასწორია."
    case "flitt_disabled":
    case "payment_unavailable":
      return "ეს გადახდის მეთოდი დროებით მიუწვდომელია."
    case "confirm_unpaid":
      return "ბარათით გაგრძელებამდე დაადასტურე, რომ ამ შეკვეთაზე ჯერ არ გადაგიხდია."
    case "checkout_unavailable":
      return "ამ მოთხოვნის ბარათით განახლება ვერ შესრულდა. გადაამოწმე მისი მიმდინარე სტატუსი ან მიმართე მხარდაჭერას."
    case "checkout_listing_inactive":
      return "გადახდის გაგრძელებისთვის განცხადება გამოქვეყნებული და აქტიური უნდა იყოს."
    case "checkout_failed":
      return "გადახდის გვერდი ვერ გაიხსნა. გადაამოწმე შეკვეთის სტატუსი ან მიმართე მხარდაჭერას; ხელახლა ნუ გადაიხდი, თუ თანხა უკვე ჩამოგეჭრა."
    case "tbc_sync_active":
      return "სტატუსი განახლდა: TBC გადახდა დადასტურდა და boost უკვე აქტიურია."
    case "tbc_sync_pending":
      return "სტატუსი განახლდა, მაგრამ გადახდა ჯერ ისევ პროცესშია."
    case "tbc_sync_failed":
      return "სტატუსი განახლდა: TBC გადახდა ვერ დასრულდა ან გაუქმდა."
    case "tbc_sync_missing":
      return "TBC შეკვეთა ვერ მოიძებნა."
    case "tbc_sync_unavailable":
      return "ამ მოთხოვნაზე TBC სტატუსის გადამოწმება ხელმისაწვდომი არ არის."
    case "tbc_disabled":
      return "TBC ბარათით გადახდა მალე იქნება ხელმისაწვდომი"
    case "free_vip_activated":
      return "უფასო VIP გააქტიურდა 7 დღით! განცხადება უკვე ჩანს VIP რიგში."
    case "free_vip_used":
      return "უფასო პირველი VIP უკვე გამოყენებული გაქვს."
    case "free_vip_listing_inactive":
      return "უფასო VIP-ისთვის განცხადება გამოქვეყნებული და აქტიური უნდა იყოს."
    case "free_vip_unavailable":
      return "უფასო VIP აქცია ამ წუთას მიუწვდომელია."
    case "free_vip_failed":
      return "უფასო VIP ვერ გააქტიურდა. სცადე ხელახლა."
    default:
      return value || ""
  }
}

export default async function DashboardListingPromotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<{ flash?: string | string[] }>
}) {
  const { id } = await params
  const query = (await searchParams) ?? {}
  const flash = typeof query.flash === "string" ? flashLabel(query.flash) : ""
  const flashToneClass = FLASH_TONE_CLASSES[flashTone(typeof query.flash === "string" ? query.flash : undefined)]
  const payment = getBoostPaymentConfig()
  const tbcEnabled = payment.tbcCheckoutEnabled
  const flittEnabled = payment.flittCheckoutEnabled
  const flittSandbox = flittEnabled && payment.flittMode === "test"
  const paymentAvailable = flittEnabled || tbcEnabled || payment.hasBankDetails || payment.hasExternalPaymentUrl

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect(`/login?next=${encodeURIComponent(`/dashboard/listings/${id}/promote`)}`)

  await reconcileExpiredBoostOrders()

  const [{ data: listing }, { data: products }, { data: orders }, { count: freeVipUsedCount }, { data: catalogRow }] = await Promise.all([
    supabase
      .from("listings")
      .select("id, seller_id, slug, title, status, cover_image_url, price, currency, is_vip, vip_until, promoted_until, featured_until, featured_slot, home_banner_until, home_banner_slot")
      .eq("id", id)
      .eq("seller_id", user.id)
      .maybeSingle(),
    supabase
      .from("listing_boost_products")
      .select("id, name, placement, duration_days, price, currency, description, is_active, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("listing_boost_orders")
      .select(`
        id,
        listing_id,
        seller_id,
        product_id,
        status,
        payment_method,
        payment_reference,
        amount,
        currency,
        payment_provider,
        provider_payment_id,
        provider_checkout_url,
        provider_status,
        provider_result_code,
        checkout_session_started_at,
        last_payment_sync_at,
        paid_at,
        cancelled_at,
        failure_reason,
        notes,
        admin_note,
        starts_at,
        ends_at,
        approved_at,
        reviewed_by,
        created_at,
        updated_at,
        listing_boost_products(name, placement, duration_days)
      `)
      .eq("listing_id", id)
      .eq("seller_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("listing_boost_orders")
      .select("id", { count: "exact", head: true })
      .eq("seller_id", user.id)
      .eq("payment_method", "promo_first_vip"),
    // Card data for the package previews (own listing; the view is security_invoker).
    supabase
      .from("listings_catalog")
      .select("*")
      .eq("id", id)
      .eq("seller_id", user.id)
      .maybeSingle(),
  ])

  if (!listing) notFound()

  const state = promotionStateFromListing(listing)
  const previewItem: CatalogListing = (catalogRow as CatalogListing | null) ?? {
    id: listing.id,
    slug: listing.slug,
    title: listing.title,
    price: Number(listing.price),
    currency: listing.currency,
    condition: "",
    city: null,
    is_vip: false,
    brand_name: null,
    size_label: null,
    category_name: "",
    seller_username: null,
    cover_image_url: listing.cover_image_url,
  }
  const freeVipAvailable = isFirstFreeVipEnabled() && (freeVipUsedCount ?? 0) === 0 && listing.status === "active"
  const typedProducts = (products ?? []) as BoostProduct[]
  const orderRows = (orders ?? []) as PromoteBoostOrderRow[]
  const typedOrders = orderRows.map((item) => ({
    ...item,
    product_name: item.listing_boost_products?.name ?? null,
    placement: item.listing_boost_products?.placement ?? null,
    duration_days: item.listing_boost_products?.duration_days ?? null,
  })) as BoostOrder[]

  return (
    <main className="ui-container ui-section">
      <UiPageHeader
        eyebrow="მეტი ხილვადობა"
        title="გახადე განცხადება VIP"
        description={<>აირჩიე სასურველი პაკეტი. {flittEnabled || tbcEnabled ? "ბარათით გადახდის დადასტურების შემდეგ პაკეტი ავტომატურად გააქტიურდება." : "ბარათით გადახდა დროებით მიუწვდომელია."} {flittSandbox ? "ამ გარემოში გადახდა სატესტოა." : null}</>}
        actions={
          <>
            <Link href="/dashboard/billing" className="ui-btn-secondary">შეკვეთები და გადახდები</Link>
            <Link href="/dashboard/listings" className="ui-btn-secondary">უკან განცხადებებზე</Link>
          </>
        }
      />

      {flash ? <div role={flashToneClass === FLASH_TONE_CLASSES.error ? "alert" : "status"} className={`mt-6 rounded-[1.2rem] border px-4 py-3 text-sm font-semibold ${flashToneClass}`}>{flash}</div> : null}

      {freeVipAvailable ? (
        <section data-free-first-vip className="mt-6 flex flex-col gap-4 rounded-[1.5rem] border border-brand/20 bg-brand-soft px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="ui-eyebrow">გაშვების აქცია</div>
            <h2 className="mt-2 text-xl font-black text-text">პირველი VIP — უფასოდ, 7 დღით</h2>
            <p className="mt-1 text-sm leading-6 text-text-soft">
              განცხადება მიიღებს VIP ბეჯს და გამოჩნდება მთავარი გვერდის VIP რიგში. ერთხელ, ერთ განცხადებაზე, ბარათის გარეშე.
            </p>
          </div>
          <form action={claimFirstFreeVipAction}>
            <input type="hidden" name="listingId" value={listing.id} />
            <ModerationSubmitButton idleLabel="VIP-ის უფასოდ ჩართვა" pendingLabel="აქტიურდება…" className="ui-btn-primary w-full sm:w-auto" />
          </form>
        </section>
      ) : null}

      <section className="mt-6 grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <div className="ui-card p-6">
          <div className="ui-eyebrow">განცხადება</div>
          <div className="mt-4 flex gap-4">
            <div className="h-28 w-24 overflow-hidden rounded-[1.2rem] bg-surface-alt">
              <SmartImage src={listing.cover_image_url} alt={listing.title} wrapperClassName="h-full w-full" fallbackLabel="სურათი არ არის" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-2xl font-black text-text">{listing.title}</h2>
              <div className="mt-2 text-sm text-text-soft">სტატუსი: {listingStatusLabel(listing.status)}</div>
              <div className="mt-2 text-sm font-semibold text-text">{listing.price} {listing.currency === "GEL" ? "₾" : listing.currency}</div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                <span className={state.isVip ? "ui-pill-vip-soft" : "ui-pill !bg-surface-alt !px-3 !py-1 text-text-soft"}>VIP {state.vipUntil ? `· ${formatDateOnly(state.vipUntil.toISOString())}` : ""}</span>
                <span className={state.isPromoted ? "ui-pill-promoted" : "ui-pill !bg-surface-alt !px-3 !py-1 text-text-soft"}>TOP {state.promotedUntil ? `· ${formatDateOnly(state.promotedUntil.toISOString())}` : ""}</span>
                <span className={state.isFeatured ? "ui-pill-featured" : "ui-pill !bg-surface-alt !px-3 !py-1 text-text-soft"}>VIP MAX {state.featuredUntil ? `· ${formatDateOnly(state.featuredUntil.toISOString())}` : ""}</span>
                <span className={state.isHomeBanner ? "ui-pill-soft" : "ui-pill !bg-surface-alt !px-3 !py-1 text-text-soft"}>ბანერი {state.homeBannerUntil ? `· ${formatDateOnly(state.homeBannerUntil.toISOString())}` : ""}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="ui-card p-6">
          <div className="ui-eyebrow">გადახდის გზა</div>
          <h2 className="mt-3 text-2xl font-black text-text">გადახდის ინსტრუქცია</h2>
          <div className="mt-4 space-y-3 text-sm leading-7 text-text-soft">
            <p>1. აირჩიე სასურველი პაკეტი და შექმენი შეკვეთა.</p>
            <p>2. {flittEnabled ? "გადახვალ Flitt-ის დაცულ გადახდის გვერდზე" : tbcEnabled ? "გადახვალ ბანკის დაცულ გადახდის გვერდზე" : "გამოიყენე ხელმისაწვდომი გადახდის მეთოდი"}.</p>
            <p>3. გადახდის დადასტურების შემდეგ არჩეული პაკეტი ავტომატურად გააქტიურდება.</p>
            {payment.hasBankDetails ? <p>საბანკო გადარიცხვისას გამოიყენე რეფერენსი დანიშნულებაში; დადასტურება ჩვეულებრივ ხდება {payment.approvalTime}-ში.</p> : null}
          </div>

          <div className="mt-5 rounded-[1.25rem] border border-line bg-white px-4 py-4 text-sm text-text-soft">
            <div className="font-semibold text-text">დაცული ონლაინ გადახდა</div>
            <div className="mt-1">Flitt checkout-ზე გამოიყენება Visa/Mastercard ბარათი; Apple Pay და Google Pay ხელმისაწვდომობა დამოკიდებულია მოწყობილობასა და მერჩანტის აქტიურ კონფიგურაციაზე.</div>
            <div className="mt-2 text-xs">SamoSell ამ checkout-ით მხოლოდ VIP/TOP/VIP MAX/Home Banner მომსახურების საფასურს იღებს — ნივთის გაყიდვის თანხას არა.</div>
          </div>

          <div className="mt-4 space-y-4 rounded-[1.25rem] border border-dashed border-line bg-surface-alt px-4 py-4 text-sm text-text-soft">
            {payment.hasBankDetails ? (
              <div className="space-y-2">
                <div className="font-semibold text-text">საბანკო გადარიცხვა</div>
                {payment.bankName ? <div>ბანკი: <span className="font-medium text-text">{payment.bankName}</span></div> : null}
                {payment.accountHolder ? <div>მიმღები: <span className="font-medium text-text">{payment.accountHolder}</span></div> : null}
                {payment.accountNumber ? <div>ანგარიში / IBAN: <span className="font-mono text-xs text-text sm:text-sm">{payment.accountNumber}</span></div> : null}
              </div>
            ) : null}

            {flittSandbox ? (
              <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900">
                <div className="font-semibold">Flitt Sandbox</div>
                <div>ეს არის სატესტო გადახდა: თანხა რეალურად არ ჩამოიჭრება, მაგრამ Preview-ში VIP/boost შეკვეთის სრული აქტივაციის ჯაჭვი მოწმდება.</div>
              </div>
            ) : null}

            {tbcEnabled ? (
              <div className="space-y-2">
                <div className="font-semibold text-text">TBC Checkout</div>
                <div>ეს მეთოდი გახსნის ბანკის გადახდის გვერდს და დასრულების შემდეგ ისევ შეკვეთების გვერდზე დაგაბრუნებს.</div>
              </div>
            ) : !flittEnabled ? <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 font-semibold text-amber-900">ბარათით გადახდა დროებით მიუწვდომელია</div> : null}

            {payment.hasExternalPaymentUrl ? (
              <div className="space-y-2">
                <div className="font-semibold text-text">გარე ბარათის გადახდა</div>
                <a href={payment.externalPaymentUrl} target="_blank" rel="noreferrer" className="ui-btn-secondary">გადახდის ბმულის გახსნა</a>
              </div>
            ) : null}

            {payment.hasBankDetails ? <div>{payment.note}</div> : null}
            <div>{payment.proofHint}</div>
            <div>
              კითხვებისთვის: <a href={`mailto:${payment.paymentContactEmail}`} className="font-semibold text-brand underline underline-offset-4">{payment.paymentContactEmail}</a>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 ui-card p-6">
        <div className="ui-eyebrow">4 პაკეტი · 7 დღე</div>
        <h2 className="mt-3 text-2xl font-black text-text">აირჩიე როგორ გინდა გამოჩნდე</h2>
        <p className="mt-2 text-sm leading-7 text-text-soft">თუ იგივე პაკეტი უკვე აქტიურია, ახალი 7 დღე მიმდინარე დასრულების თარიღიდან დაემატება.</p>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {typedProducts.map((product) => {
            const suggestedReference = buildSuggestedBoostReference(listing.id, product.id)
            const activeUntil = activePromotionEndsAt(listing, product.placement)
            const benefits = boostProductBenefits(product.placement)
            const packageName = boostProductName(product.name, product.placement)
            return (
              <form key={product.id} action={createBoostOrderAction} className={`flex h-full flex-col rounded-[1.5rem] border p-5 shadow-sm ${product.placement === "combo" ? "border-[#d9b95f] bg-[linear-gradient(145deg,#fffdf5,#f7efd4)]" : "border-line bg-surface-alt"}`}>
                <input type="hidden" name="listingId" value={listing.id} suppressHydrationWarning />
                <input type="hidden" name="productId" value={product.id} suppressHydrationWarning />
                <input type="hidden" name="nextPath" value={`/dashboard/listings/${listing.id}/promote`} suppressHydrationWarning />
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="ui-eyebrow">{product.placement === "combo" ? "ყველაზე სრული" : "7 დღე"}</div>
                    <div className="mt-2 text-2xl font-black text-text">{packageName}</div>
                    <div className="mt-1 font-mono text-xs text-text-soft">მომსახურების კოდი: {product.id}</div>
                    <div className="mt-2 text-sm leading-7 text-text-soft">{product.description || "—"}</div>
                  </div>
                  <div className="shrink-0 rounded-2xl bg-brand px-4 py-3 text-center text-white"><div className="text-lg font-black">{product.price} ₾</div><div className="text-[11px] font-semibold text-white/75">7 დღე</div></div>
                </div>

                <ul className="mt-5 space-y-2 text-sm text-text">
                  {benefits.map((benefit) => <li key={benefit} className="flex gap-2"><span className="font-black text-brand">✓</span><span>{benefit}</span></li>)}
                </ul>

                {activeUntil ? <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><span className="font-bold">აქტიურია:</span> {formatDateOnly(activeUntil.toISOString())}-მდე. ხელახლა შეძენა ვადას 7 დღით გააგრძელებს.</div> : null}

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-text">გადახდის მეთოდი</label>
                    <select name="paymentMethod" defaultValue={flittEnabled ? "flitt" : tbcEnabled ? "tbc_checkout" : "bank_transfer"} className="ui-input" suppressHydrationWarning>
                      {flittEnabled ? <option value="flitt">{flittSandbox ? "ბარათით გადახდა — სატესტო" : "ბარათით გადახდა — Flitt"}</option> : null}
                      {tbcEnabled ? <option value="tbc_checkout">TBC Checkout — რეკომენდებული</option> : null}
                      {payment.hasBankDetails ? <option value="bank_transfer">საბანკო გადარიცხვა</option> : null}
                      {payment.hasExternalPaymentUrl ? <option value="card_external">გარე ბარათის ლინკი</option> : null}
                    </select>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-text">გადახდის რეფერენსი</label>
                    <input name="paymentReference" defaultValue={suggestedReference} className="ui-input" placeholder="მაგ: SS-AB12CD-VIP7D" suppressHydrationWarning />
                    <div className="mt-2 text-xs leading-5 text-text-soft">ეს რეფერენსი გამოიყენე გადარიცხვის დანიშნულებაში ან მოგვწერე, თუ გადამოწმება დაგვჭირდება.</div>
                  </div>
                </div>

                <div className="mt-4">
                  <label className="mb-2 block text-sm font-semibold text-text">შენიშვნა</label>
                  <textarea name="notes" className="min-h-24 w-full rounded-[1rem] border border-line bg-white px-4 py-3 text-sm text-text outline-none transition placeholder:text-text-soft focus:border-brand focus:ring-4 focus:ring-brand-soft/70" placeholder="სურვილის შემთხვევაში მიუთითე დამატებითი დეტალი: გადახდის დრო, გამოყენებული არხი ან საკონტაქტო ინფორმაცია" suppressHydrationWarning />
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
                  <div className="text-xs leading-5 text-text-soft">{flittEnabled || tbcEnabled ? "გადახდის დადასტურების შემდეგ პაკეტი ავტომატურად გააქტიურდება." : "აირჩიე ხელმისაწვდომი გადახდის მეთოდი."}</div>
                  <div className="flex flex-wrap items-center gap-2">
                  <BoostPreviewDialog packageName={packageName}>
                    <BoostPlacementPreview placement={product.placement} item={previewItem} />
                  </BoostPreviewDialog>
                  {paymentAvailable && listing.status === "active" ? <ModerationSubmitButton className="ui-btn-primary" idleLabel={boostProductCta(product.placement)} pendingLabel="შეკვეთა მზადდება…" /> : <button disabled className="ui-btn-secondary disabled:opacity-60">{listing.status !== "active" ? "ჯერ გამოაქვეყნე განცხადება" : "გადახდა დროებით მიუწვდომელია"}</button>}
                  </div>
                </div>
              </form>
            )
          })}
        </div>
      </section>

      <section className="mt-8 ui-card p-6">
        <div className="ui-eyebrow">ისტორია</div>
        <h2 className="mt-3 text-2xl font-black text-text">ბოლო მოთხოვნები</h2>

        <div className="mt-6 space-y-4">
          {typedOrders.length > 0 ? typedOrders.map((order) => (
            <div key={order.id} className="rounded-[1.25rem] border border-line bg-surface-alt p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-text">{order.product_name || order.product_id}</div>
                  <div className="mt-1 text-sm text-text-soft">{placementLabel(order.placement)} · {order.amount} {order.currency === "GEL" ? "₾" : order.currency}</div>
                </div>
                <span className="ui-pill !px-3 !py-1 text-xs">{boostStatusLabel(order.status, order.ends_at)}</span>
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="rounded-[1rem] bg-white px-4 py-3 text-sm text-text-soft"><span className="font-semibold text-text">მეთოდი:</span> {paymentMethodLabel(order.payment_method)}</div>
                <div className="rounded-[1rem] bg-white px-4 py-3 text-sm text-text-soft"><span className="font-semibold text-text">რეფერენსი:</span> {order.payment_reference || "—"}</div>
                <div className="rounded-[1rem] bg-white px-4 py-3 text-sm text-text-soft"><span className="font-semibold text-text">შეიქმნა:</span> {formatDateOnly(order.created_at)}</div>
                <div className="rounded-[1rem] bg-white px-4 py-3 text-sm text-text-soft"><span className="font-semibold text-text">ვადა:</span> {order.ends_at ? formatDateOnly(order.ends_at) : "—"}</div>
                {order.provider_status ? <div className="rounded-[1rem] bg-white px-4 py-3 text-sm text-text-soft"><span className="font-semibold text-text">{order.payment_provider === "tbc_checkout" ? "TBC სტატუსი:" : "გადახდის სტატუსი:"}</span> {order.payment_provider === "tbc_checkout" ? tbcProviderStatusLabel(order.provider_status) : order.provider_status}</div> : null}
                {order.last_payment_sync_at ? <div className="rounded-[1rem] bg-white px-4 py-3 text-sm text-text-soft"><span className="font-semibold text-text">ბოლო სინქი:</span> {formatDateOnly(order.last_payment_sync_at)}</div> : null}
              </div>
              {order.failure_reason ? <div className="mt-3 rounded-[1rem] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">გადახდის მიზეზი: {order.failure_reason}</div> : null}
              {order.notes ? <div className="mt-3 rounded-[1rem] bg-white px-4 py-3 text-sm text-text-soft">შენი შენიშვნა: {order.notes}</div> : null}
              {order.admin_note ? <div className="mt-3 rounded-[1rem] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">ადმინის შენიშვნა: {order.admin_note}</div> : null}
              <BoostCheckoutRecovery order={order} nextPath={`/dashboard/listings/${listing.id}/promote`} enabled={flittEnabled && listing.status === "active"} />
              {flittEnabled && order.payment_provider === "flitt" ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href={`/payment/result?order=${encodeURIComponent(order.id)}`} className={order.status === "pending_payment" ? "ui-btn-primary" : "ui-btn-secondary"}>სტატუსის შემოწმება</Link>
                  {order.provider_checkout_url && order.status === "pending_payment" ? (
                    <a href={order.provider_checkout_url} target="_blank" rel="noreferrer" className="ui-btn-secondary">Flitt-ით გადახდის გაგრძელება</a>
                  ) : null}
                </div>
              ) : null}
              {tbcEnabled && order.payment_provider === "tbc_checkout" ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <form action={refreshBoostOrderStatusAction}>
                    <input type="hidden" name="orderId" value={order.id} suppressHydrationWarning />
                    <input type="hidden" name="nextPath" value={`/dashboard/listings/${listing.id}/promote`} suppressHydrationWarning />
                    <ModerationSubmitButton className={order.status === "pending_payment" ? "ui-btn-primary" : "ui-btn-secondary"} idleLabel="სტატუსის გადამოწმება" pendingLabel="სტატუსი მოწმდება…" />
                  </form>
                  {order.provider_checkout_url && order.status === "pending_payment" ? (
                    <a href={order.provider_checkout_url} target="_blank" rel="noreferrer" className="ui-btn-secondary">TBC-ით გადახდის გაგრძელება</a>
                  ) : null}
                </div>
              ) : null}
            </div>
          )) : <div className="rounded-[1.25rem] border border-dashed border-line px-5 py-8 text-sm text-text-soft">ჯერ არცერთი VIP განთავსების შეკვეთა არ გაქვს შექმნილი.</div>}
        </div>
      </section>
    </main>
  )
}
