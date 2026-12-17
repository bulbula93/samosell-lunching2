import HomeBannerOfferCard from "@/components/dashboard/HomeBannerOfferCard"
import Link from "next/link"
import { redirect } from "next/navigation"
import ListingManagementCard, {
  type ListingManagementItem,
} from "@/components/dashboard/ListingManagementCard"
import MyListingsPagination from "@/components/dashboard/MyListingsPagination"
import { requireAuthenticatedUser } from "@/lib/auth"
import { isFirstFreeVipAvailableFor } from "@/lib/free-vip-eligibility"
import { normalizeListingPublicId } from "@/lib/listings"
import {
  MY_LISTINGS_FILTERS,
  MY_LISTINGS_PAGE_SIZE,
  getMyListingsPath,
  isListingStatus,
  parseMyListingsFilter,
  parseMyListingsPage,
  type MyListingsFilter,
} from "@/lib/my-listings"

type MyListingsSearchParams = {
  created?: string | string[]
  updated?: string | string[]
  status?: string | string[]
  flash?: string | string[]
  page?: string | string[]
  q?: string | string[]
}

const LISTING_SELECT =
  "id, public_id, title, slug, price, currency, sale_type, status, created_at, updated_at, cover_image_url, is_vip, vip_until, promoted_until, featured_until, featured_slot"

function readParam(value?: string | string[]) {
  return typeof value === "string" ? value : ""
}

function getFlashMessage(params: MyListingsSearchParams) {
  if (readParam(params.created)) return "განცხადება წარმატებით შეიქმნა."
  if (readParam(params.updated)) return "განცხადება წარმატებით განახლდა."

  switch (readParam(params.flash)) {
    case "created":
      return "განცხადება წარმატებით შეიქმნა."
    case "updated":
      return "განცხადება წარმატებით განახლდა."
    case "deleted":
      return "განცხადება წაიშალა."
    case "payment_history":
      return "ამ განცხადების წაშლა შეუძლებელია, რადგან მას რეალური VIP/გადახდის ისტორია აქვს. საჭიროების შემთხვევაში გადაიტანე არქივში."
    case "open_payment":
      return "ამ განცხადებაზე VIP-ის გადახდა დაწყებულია, ამიტომ ჯერ ვერ წაიშლება. გადაიტანე არქივში ან სცადე 12 საათში."
    case "rate_limited":
      return "ძალიან ბევრი წაშლის მცდელობა დაფიქსირდა. ცოტა ხანში სცადე ხელახლა."
    case "error":
      return "განცხადების წაშლა ვერ შესრულდა. გვერდი განაახლე და სცადე ხელახლა."
    default:
      return ""
  }
}

function countQueryForFilter(
  supabase: Awaited<ReturnType<typeof requireAuthenticatedUser>>["supabase"],
  userId: string,
  filter: MyListingsFilter
) {
  const query = supabase
    .from("listings")
    .select("id", { count: "exact", head: true })
    .eq("seller_id", userId)

  return filter === "all" ? query : query.eq("status", filter)
}

export default async function DashboardListingsPage({
  searchParams,
}: {
  searchParams?: Promise<MyListingsSearchParams>
}) {
  const params = (await searchParams) ?? {}
  const activeFilter = parseMyListingsFilter(readParam(params.status))
  const page = parseMyListingsPage(readParam(params.page))
  const rawPublicId = readParam(params.q).trim().slice(0, 32)
  const publicId = normalizeListingPublicId(rawPublicId)
  const hasPublicIdSearch = rawPublicId.length > 0
  const rangeFrom = (page - 1) * MY_LISTINGS_PAGE_SIZE
  const rangeTo = rangeFrom + MY_LISTINGS_PAGE_SIZE - 1
  const flashMessage = getFlashMessage(params)
  const flashIsWarning = ["payment_history", "open_payment", "rate_limited", "error"].includes(readParam(params.flash))

  const { supabase, user } = await requireAuthenticatedUser(
    getMyListingsPath(activeFilter, page, publicId)
  )

  let listingsQuery = supabase
    .from("listings")
    .select(LISTING_SELECT, { count: "exact" })
    .eq("seller_id", user.id)

  if (activeFilter !== "all") {
    listingsQuery = listingsQuery.eq("status", activeFilter)
  }
  if (hasPublicIdSearch) {
    listingsQuery = listingsQuery.eq("public_id", publicId || "__INVALID_PUBLIC_ID__")
  }

  listingsQuery = listingsQuery
    .order("updated_at", { ascending: false })
    .order("created_at", { ascending: false })
    .range(rangeFrom, rangeTo)

  const [freeVipEligible, listingsResponse, ...countResponses] = await Promise.all([
    isFirstFreeVipAvailableFor(supabase, user.id),
    listingsQuery,
    ...MY_LISTINGS_FILTERS.map((filter) =>
      countQueryForFilter(supabase, user.id, filter.value)
    ),
  ])

  const queryError =
    listingsResponse.error || countResponses.find((response) => response.error)?.error

  if (queryError) {
    console.error("my_listings_query_failed", queryError.message)
    throw new Error("MY_LISTINGS_QUERY_FAILED")
  }

  const rawListings = listingsResponse.data ?? []
  if (rawListings.some((item) => !isListingStatus(item.status))) {
    console.error("my_listings_invalid_status")
    throw new Error("MY_LISTINGS_INVALID_STATUS")
  }

  const listings = rawListings as ListingManagementItem[]
  // Optional extra: the list must still open if this count is unavailable.
  const activeIds = listings.filter((item) => item.status === "active").map((item) => item.id)
  const interestResponse = activeIds.length > 0
    ? await supabase.rpc("get_favorite_offer_counts", { p_listing_ids: activeIds })
    : { data: [] }
  const interestCounts = new Map(
    ((interestResponse.data ?? []) as { listing_id: string; candidate_count: number }[])
      .map((row) => [row.listing_id, Number(row.candidate_count)] as const),
  )
  const totalCount = listingsResponse.count ?? 0
  const totalPages = Math.max(1, Math.ceil(totalCount / MY_LISTINGS_PAGE_SIZE))

  if (totalCount > 0 && page > totalPages) {
    redirect(getMyListingsPath(activeFilter, totalPages, publicId))
  }

  const counts = Object.fromEntries(
    MY_LISTINGS_FILTERS.map((filter, index) => [
      filter.value,
      countResponses[index]?.count ?? 0,
    ])
  ) as Record<MyListingsFilter, number>
  const accountIsEmpty = counts.all === 0

  return (
    <main className="min-h-screen bg-bg py-7 text-text sm:py-10">
      <div className="ui-container max-w-6xl">
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="ui-eyebrow">გაყიდვების სივრცე</p>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
              ჩემი განცხადებები
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-text-soft sm:text-base">
              ნახე, განაახლე და უსაფრთხოდ მართე საკუთარი განცხადებების ხილვადობა.
            </p>
          </div>
          <Link href="/dashboard/listings/new" className="ui-btn-primary w-full sm:w-auto">
            <span aria-hidden="true" className="mr-2 text-lg">＋</span>
            ახალი განცხადება
          </Link>
        </header>

        {flashMessage ? (
          <p
            role="status"
            className={`mt-6 rounded-xl border px-4 py-3 text-sm font-semibold ${
              flashIsWarning
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {flashMessage}
          </p>
        ) : null}

        {!accountIsEmpty ? <HomeBannerOfferCard /> : null}

        <form action="/dashboard/listings" role="search" className="ui-card mt-7 flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
          {activeFilter !== "all" ? <input type="hidden" name="status" value={activeFilter} /> : null}
          <label className="min-w-0 flex-1 text-sm font-bold text-text" htmlFor="my-listings-public-id">
            მოძებნე ნივთის ID-ით
            <input
              id="my-listings-public-id"
              type="search"
              name="q"
              defaultValue={rawPublicId}
              maxLength={32}
              placeholder="მაგ. SS-A83F2C00"
              className="mt-2 h-12 w-full rounded-xl border border-line bg-white px-4 text-sm uppercase text-text outline-none transition placeholder:normal-case placeholder:text-text-soft focus:border-brand focus:ring-4 focus:ring-brand-soft"
            />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="ui-btn-primary flex-1 sm:flex-none">მოძებნა</button>
            {hasPublicIdSearch ? (
              <Link href={getMyListingsPath(activeFilter)} className="ui-btn-secondary flex-1 sm:flex-none">
                გასუფთავება
              </Link>
            ) : null}
          </div>
        </form>

        <nav aria-label="განცხადებების სტატუსით გაფილტვრა" className="mt-7">
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0">
            {MY_LISTINGS_FILTERS.map((filter) => {
              const isActive = filter.value === activeFilter
              return (
                <Link
                  key={filter.value}
                  href={getMyListingsPath(filter.value, 1, publicId)}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex min-h-11 shrink-0 items-center rounded-xl border px-4 py-2 text-sm font-bold transition ${
                    isActive
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-white text-text-soft hover:border-brand/40 hover:bg-brand-soft/40 hover:text-text"
                  }`}
                >
                  {filter.label}
                  <span
                    className={`ml-2 rounded-full px-2 py-0.5 text-xs ${
                      isActive ? "bg-white/15 text-white" : "bg-surface-alt text-text-soft"
                    }`}
                  >
                    {counts[filter.value]}
                  </span>
                </Link>
              )
            })}
          </div>
        </nav>

        {listings.length > 0 ? (
          <>
            <section aria-label="ჩემი განცხადებების სია" className="mt-6 space-y-4">
              {listings.map((item) => (
                <ListingManagementCard key={item.id} item={item} filter={activeFilter} freeVipEligible={freeVipEligible} interestedCount={interestCounts.get(item.id) ?? 0} />
              ))}
            </section>
            <MyListingsPagination
              filter={activeFilter}
              page={page}
              totalPages={totalPages}
              totalItems={totalCount}
              publicId={publicId}
            />
          </>
        ) : (
          <section
            role="status"
            className="ui-card mt-6 border-dashed px-5 py-12 text-center sm:px-8 sm:py-16"
          >
            <div
              aria-hidden="true"
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-2xl text-brand"
            >
              {accountIsEmpty ? "＋" : "⌕"}
            </div>
            <h2 className="mt-5 text-2xl font-black">
              {accountIsEmpty
                ? "პირველი განცხადება დაამატე"
                : hasPublicIdSearch
                  ? "ამ ID-ით განცხადება ვერ მოიძებნა"
                : "ამ სტატუსით განცხადება არ არის"}
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-text-soft">
              {accountIsEmpty
                ? "ატვირთე ნივთის ფოტოები, მიუთითე ფასი და რამდენიმე წუთში გამოაქვეყნე."
                : hasPublicIdSearch
                  ? "გადაამოწმე ნივთის ID და სცადე თავიდან. ძიება მხოლოდ შენს განცხადებებში სრულდება."
                : "აირჩიე სხვა სტატუსი ან დაბრუნდი ყველა განცხადების სიაში."}
            </p>
            {accountIsEmpty ? (
              <Link href="/dashboard/listings/new" className="ui-btn-primary mt-7">
                განცხადების დამატება
              </Link>
            ) : hasPublicIdSearch ? (
              <Link href={getMyListingsPath(activeFilter)} className="ui-btn-secondary mt-7">
                ძიების გასუფთავება
              </Link>
            ) : (
              <Link href="/dashboard/listings" className="ui-btn-secondary mt-7">
                ყველა განცხადება
              </Link>
            )}
          </section>
        )}
      </div>
    </main>
  )
}
