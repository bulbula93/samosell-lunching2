import type { Metadata } from "next"
import Link from "next/link"
import SmartImage from "@/components/shared/SmartImage"
import { pageByViews, PICK_FILTERS, PICK_PRODUCTS, PICK_WEEKS, pickResultText, picksPath, type PickFilter } from "@/lib/admin-picks"
import { requireAdminUser } from "@/lib/auth"
import { formatDateOnly, promotionStateFromListing } from "@/lib/boosts"
import { createAdminClient } from "@/lib/supabase/admin"
import { pickListingsAction, setPicksOnlyAction } from "./actions"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "VIP და სოციალური პოსტები | SamoSell", robots: { index: false, follow: false } }

const PAGE_SIZE = 48
const FILTER_LABEL: Record<PickFilter, string> = { all: "ყველა აქტიური", promoted: "ახლა VIP / TOP", queued: "პოსტების რიგში", blocked: "პოსტებში აკრძალული" }
/** The homepage shows at most this many VIP cards (lib/home-page.ts). */
const HOME_VIP_LIMIT = 12

/**
 * Real views: distinct visitors per day, kept in listing_view_totals (listings.views_count is a legacy column).
 * The table is server-only, so call this after the admin check. null = unavailable, e.g. on a Preview.
 */
async function loadViews(): Promise<Map<string, number> | null> {
  try {
    const { data, error } = await createAdminClient().from("listing_view_totals").select("listing_id, measured_views").order("measured_views", { ascending: false }).limit(1000)
    return error ? null : new Map((data ?? []).map((row) => [String(row.listing_id), Number(row.measured_views)]))
  } catch { return null }
}

type Pick = { listing_id: string; mode: "queued" | "blocked"; picked_at: string; used_at: string | null }
type Order = { listing_id: string; product_id: string; payment_method: string; amount: number; ends_at: string }

function source(order: Order) {
  if (order.payment_method === "admin_gift") return "შენი საჩუქარი"
  if (order.payment_method === "promo_first_vip") return "გამყიდველის უფასო პირველი VIP"
  return "ფასიანი"
}

export default async function AdminPicksPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; filter?: string | string[]; sort?: string | string[]; page?: string | string[]; ok?: string | string[]; error?: string | string[] }>
}) {
  const params = await searchParams
  const text = (value?: string | string[]) => (typeof value === "string" ? value : "")
  const q = text(params.q).trim().slice(0, 80)
  const filter = PICK_FILTERS.find((item) => item === params.filter) ?? "all"
  const sort = params.sort === "views" ? "views" : "new"
  const page = Math.max(1, Math.min(1000, Number.parseInt(text(params.page), 10) || 1))
  const { supabase } = await requireAdminUser("/dashboard")
  const now = new Date().toISOString()

  const [picksResponse, controlResponse, vipCount, views] = await Promise.all([
    supabase.from("social_listing_picks").select("listing_id, mode, picked_at, used_at").order("picked_at").limit(1000),
    supabase.from("social_control").select("picks_only").eq("singleton", true).maybeSingle(),
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("status", "active").eq("is_vip", true).gt("vip_until", now),
    loadViews(),
  ])
  const picks = new Map(((picksResponse.data ?? []) as Pick[]).map((pick) => [pick.listing_id, pick]))
  const waiting = [...picks.values()].filter((pick) => pick.mode === "queued" && !pick.used_at)
  const position = new Map(waiting.map((pick, index) => [pick.listing_id, index + 1]))
  const picksOnly = controlResponse.data?.picks_only === true

  const columns = "id, title, slug, price, currency, city, cover_image_url, favorites_count, is_vip, vip_until, promoted_until, featured_until, home_banner_until"
  const byViews = sort === "views" && views !== null
  let query = supabase.from("listings")
    .select(columns, { count: "exact" })
    .eq("status", "active")
    .order("published_at", { ascending: false, nullsFirst: false }).order("id")
  // % and _ are wildcards in ilike; a search for them should be literal.
  if (q) query = query.ilike("title", `%${q.replace(/[\\%_]/g, "\\$&")}%`)
  if (filter === "promoted") query = query.or(`vip_until.gt.${now},promoted_until.gt.${now},featured_until.gt.${now},home_banner_until.gt.${now}`)
  if (filter === "queued") query = query.in("id", waiting.map((pick) => pick.listing_id))
  if (filter === "blocked") query = query.in("id", [...picks.values()].filter((pick) => pick.mode === "blocked").map((pick) => pick.listing_id))
  // Views live in another table: rank the matching listings (up to 1000) here, then show one page of them.
  const listingsResponse = await (byViews ? query.range(0, 999) : query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1))
  const matching = listingsResponse.data ?? []
  const byId = new Map(matching.map((item) => [item.id as string, item]))
  const listings = byViews ? pageByViews([...byId.keys()], views, page, PAGE_SIZE).map((id) => byId.get(id)!) : matching
  const total = listingsResponse.count ?? 0

  const ordersResponse = listings.length
    ? await supabase.from("listing_boost_orders").select("listing_id, product_id, payment_method, amount, ends_at")
      .in("listing_id", listings.map((item) => item.id)).eq("status", "active").gt("ends_at", now).order("ends_at")
    : { data: [], error: null }
  // Several weeks of one package are several orders: show one line with the latest end date.
  const orders = new Map<string, Map<string, Order>>()
  for (const order of (ordersResponse.data ?? []) as Order[]) {
    const own = orders.get(order.listing_id) ?? new Map<string, Order>()
    own.set(`${order.product_id}:${order.payment_method}`, order)
    orders.set(order.listing_id, own)
  }

  const failed = listingsResponse.error || picksResponse.error || controlResponse.error || ordersResponse.error
  const ok = text(params.ok)
  const error = text(params.error)
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const context = <>
    <input type="hidden" name="q" value={q} />
    <input type="hidden" name="filter" value={filter} />
    <input type="hidden" name="sort" value={sort} />
    <input type="hidden" name="page" value={page} />
  </>

  return (
    <main className="ui-container ui-section">
      <section className="ui-card p-5 sm:p-7">
        <div className="ui-eyebrow">ადმინისტრირება</div>
        <h1 className="mt-2 text-2xl font-black tracking-tight text-text sm:text-4xl">VIP და სოციალური პოსტები</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-text-soft">
          მონიშნე განცხადებები და ქვემოთ აირჩიე: მიეცეს უფასო პაკეტი თუ მოხვდეს Instagram/Facebook-ის პოსტებში.
        </p>
        <ul className="mt-2 space-y-1 text-sm text-text-soft">
          {PICK_PRODUCTS.map((product) => <li key={product.id}><b className="text-text">{product.label}</b>: {product.hint}</li>)}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <span className="ui-pill">მთავარ გვერდზე VIP: {Math.min(vipCount.count ?? 0, HOME_VIP_LIMIT)} / {HOME_VIP_LIMIT}</span>
          <span className="ui-pill">პოსტების რიგში: {waiting.length}</span>
          <Link href="/admin/social" className="ui-pill">AI მარკეტინგი</Link>
          <Link href="/admin/boosts" className="ui-pill">შეკვეთები</Link>
        </div>
        {(vipCount.count ?? 0) > HOME_VIP_LIMIT ? (
          <p className="mt-3 text-sm text-amber-800">ახლა {vipCount.count} VIP-ია, მთავარი გვერდი კი მხოლოდ {HOME_VIP_LIMIT}-ს აჩვენებს. დანარჩენი კატალოგში ჩანს.</p>
        ) : null}
      </section>

      <form action={setPicksOnlyAction} className="ui-card mt-4 p-5">
        {context}
        <fieldset>
          <legend className="text-base font-bold text-text">ვინ ირჩევს განცხადებებს სოციალური პოსტებისთვის?</legend>
          <label className="mt-3 flex gap-3 text-sm text-text"><input type="radio" name="picksOnly" value="false" defaultChecked={!picksOnly} className="mt-1" />
            <span><b>ჯერ ჩემი არჩეული, დანარჩენი AI-მ შეავსოს</b><br /><span className="text-text-soft">კვირა ცარიელი არ დარჩება.</span></span></label>
          <label className="mt-3 flex gap-3 text-sm text-text"><input type="radio" name="picksOnly" value="true" defaultChecked={picksOnly} className="mt-1" />
            <span><b>მხოლოდ ჩემი არჩეული</b><br /><span className="text-text-soft">თუ რიგი ცარიელია, ნივთის პოსტის ნაცვლად ზოგადი პოსტი გამოვა.</span></span></label>
        </fieldset>
        <button className="ui-btn-secondary mt-4">შენახვა</button>
        <p className="mt-3 text-xs leading-5 text-text-soft">
          შემდეგი კვირის გეგმა ყოველ ხუთშაბათს 12:20-ზე დგება და მაშინ იღებს შენს არჩეულს. უკვე დაგეგმილ პოსტს შეცვლი <Link href="/admin/social#content" className="underline">AI მარკეტინგის კალენდარში</Link>, ღილაკით „ჩასწორება“.
        </p>
      </form>

      {ok ? <p role="status" className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{pickResultText(ok)}</p> : null}
      {error ? <p role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{pickResultText(error)}</p> : null}
      {failed ? <p role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">მონაცემები სრულად ვერ ჩაიტვირთა. განაახლე გვერდი.</p> : null}

      <form action="/admin/picks" className="mt-4 flex gap-2">
        {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
        {sort === "views" ? <input type="hidden" name="sort" value="views" /> : null}
        <input name="q" defaultValue={q} aria-label="ძებნა სათაურით" placeholder="ძებნა სათაურით" className="ui-input min-w-0 flex-1" />
        <button className="ui-btn-secondary">ძებნა</button>
      </form>
      <nav aria-label="ფილტრი" className="mt-3 flex flex-wrap gap-2">
        {PICK_FILTERS.map((item) => (
          <Link key={item} href={picksPath({ q, filter: item, sort })} aria-current={item === filter ? "page" : undefined} className={item === filter ? "ui-pill-soft" : "ui-pill"}>{FILTER_LABEL[item]}</Link>
        ))}
      </nav>
      <nav aria-label="დალაგება" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-text-soft">დალაგება:</span>
        <Link href={picksPath({ q, filter })} aria-current={sort === "new" ? "page" : undefined} className={sort === "new" ? "ui-pill-soft" : "ui-pill"}>ახალი ჯერ</Link>
        <Link href={picksPath({ q, filter, sort: "views" })} aria-current={sort === "views" ? "page" : undefined} className={sort === "views" ? "ui-pill-soft" : "ui-pill"}>ყველაზე ნახვადი</Link>
      </nav>
      {views === null ? <p role="alert" className="mt-3 text-sm text-amber-800">ნახვები ახლა ვერ ჩაიტვირთა, ამიტომ დალაგება თარიღითაა.</p> : null}

      {/* A new key after every result clears the ticks left from the previous action. */}
      <form key={`${ok}:${error}:${now}`} action={pickListingsAction} className="mt-4">
        {/* Pressing Enter would submit with the first button, which could be a "remove". A disabled first button stops that. */}
        <button type="submit" disabled hidden aria-hidden="true" />
        {context}
        {listings.length === 0 ? <div className="ui-card border-dashed px-6 py-10 text-sm text-text-soft">აქ განცხადება არ არის.</div> : (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {listings.map((item) => {
              const state = promotionStateFromListing(item)
              const own = [...(orders.get(item.id)?.values() ?? [])]
              const pick = picks.get(item.id)
              const untracked = own.length === 0 && state.isVip
              return (
                <li key={item.id} className="ui-card flex flex-col overflow-hidden has-[input[name=listingId]:checked]:ring-2 has-[input[name=listingId]:checked]:ring-brand">
                  <label className="relative block cursor-pointer">
                    <span className="block aspect-[4/5] bg-surface-alt">
                      <SmartImage src={item.cover_image_url} alt="" wrapperClassName="h-full w-full" fallbackLabel="ფოტო არ არის" sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw" />
                    </span>
                    <input type="checkbox" name="listingId" value={item.id} disabled={!item.cover_image_url} aria-label={`მონიშვნა: ${item.title}`} className="absolute left-2 top-2 h-7 w-7 accent-brand" />
                  </label>
                  <div className="flex flex-1 flex-col gap-2 p-3 text-sm">
                    <Link href={`/listing/${item.slug}`} prefetch={false} target="_blank" className="line-clamp-2 font-bold text-text hover:underline">{item.title}</Link>
                    <div className="text-text-soft">{item.price} {item.currency === "GEL" ? "₾" : item.currency} · {item.city || "—"}</div>
                    <div className="text-xs text-text-soft">ნახვა {views ? views.get(item.id) ?? 0 : "—"} · რჩეულში {item.favorites_count ?? 0}</div>

                    {own.map((order) => (
                      <div key={`${order.product_id}:${order.payment_method}`} className="rounded-xl bg-surface-alt p-2 text-xs leading-5 text-text">
                        <b>{PICK_PRODUCTS.find((product) => product.id === order.product_id)?.label ?? order.product_id}</b> · {formatDateOnly(order.ends_at)}-მდე
                        <div className="text-text-soft">{source(order)}</div>
                        {Number(order.amount) === 0 ? (
                          <button name="command" value={`remove:${item.id}:${order.product_id}`} className="mt-1 min-h-9 font-bold text-red-700 underline">მოხსნა</button>
                        ) : null}
                      </div>
                    ))}
                    {untracked ? <div className="rounded-xl bg-surface-alt p-2 text-xs text-text"><b>VIP</b> · {formatDateOnly(item.vip_until)}-მდე</div> : null}

                    {pick ? (
                      <div className="rounded-xl bg-surface-alt p-2 text-xs leading-5 text-text">
                        {pick.mode === "blocked" ? <b>პოსტებში აკრძალული</b> : pick.used_at ? <>პოსტის გეგმაში მოხვდა {formatDateOnly(pick.used_at)}</> : <b>პოსტების რიგში: #{position.get(item.id)}</b>}
                        {pick.used_at ? null : (
                          <div><button name="command" value={`social:clear:${item.id}`} className="mt-1 min-h-9 font-bold text-red-700 underline">{pick.mode === "blocked" ? "აკრძალვის მოხსნა" : "რიგიდან ამოღება"}</button></div>
                        )}
                      </div>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {pages > 1 ? (
          <nav aria-label="გვერდები" className="mt-5 flex items-center justify-center gap-4 text-sm">
            {page > 1 ? <Link className="ui-btn-secondary" href={picksPath({ q, filter, sort, page: page - 1 })}>წინა</Link> : null}
            <span>{page} / {pages}</span>
            {page < pages ? <Link className="ui-btn-secondary" href={picksPath({ q, filter, sort, page: page + 1 })}>შემდეგი</Link> : null}
          </nav>
        ) : null}

        {listings.length ? (
          <div className="sticky bottom-0 z-20 mt-5 rounded-t-2xl border border-line bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.12)]">
            <div className="text-xs font-bold text-text-soft">მონიშნულ განცხადებებს:</div>
            <div className="mt-2 grid gap-2 lg:grid-cols-2">
              <div className="flex gap-2">
                <select name="productId" aria-label="პაკეტი" defaultValue="vip_7d" className="ui-input !px-2 min-w-0 flex-1">
                  {PICK_PRODUCTS.map((product) => <option key={product.id} value={product.id}>{product.label}</option>)}
                </select>
                <select name="weeks" aria-label="ვადა" defaultValue="1" className="ui-input !w-20 !px-2 shrink-0">
                  {PICK_WEEKS.map((weeks) => <option key={weeks} value={weeks}>{weeks * 7} დღე</option>)}
                </select>
                <button name="command" value="gift" className="ui-btn-primary shrink-0 !px-4">უფასოდ მიცემა</button>
              </div>
              <div className="flex gap-2 lg:justify-end">
                <button name="command" value="social:queued" className="ui-btn-primary flex-1 !px-4 lg:flex-none">პოსტებში მოხვდეს</button>
                <button name="command" value="social:blocked" className="ui-btn-secondary flex-1 !px-4 lg:flex-none">პოსტებში არ მოხვდეს</button>
              </div>
            </div>
          </div>
        ) : null}
      </form>
    </main>
  )
}
