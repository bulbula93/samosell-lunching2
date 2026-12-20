import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import SmartImage from "@/components/shared/SmartImage"
import { requireAdminUser } from "@/lib/auth"
import { isUuid } from "@/lib/moderation"
import { storyKey } from "@/lib/social/agents/creative"
import { isEditablePost, MAX_POST_LISTINGS } from "@/lib/social/orchestrator"
import { currentSocialRuntime } from "@/lib/social/runtime"
import { createSocialStore } from "@/lib/social/supabase-store"
import { approvePostAction } from "../../actions"
import { PlatformPreview, StoryPreview } from "../../previews"
import { cancelPostAction, replaceListingsAction, saveCaptionAction } from "./actions"

export const dynamic = "force-dynamic"
// Replacing a listing converts photos for Instagram and renders the Story image.
export const maxDuration = 60
export const metadata: Metadata = { title: "პოსტის ჩასწორება | SamoSell", robots: { index: false, follow: false } }

const PAGE_SIZE = 48
const MESSAGE: Record<string, string> = {
  listings_replaced: "ნივთი შეიცვალა.", caption_saved: "ტექსტი შენახულია.",
  nothing_selected: "ჯერ მონიშნე განცხადება.", invalid_listing_count: `მონიშნე 1-დან ${MAX_POST_LISTINGS}-მდე განცხადება.`,
  listing_unavailable: "ერთ-ერთი განცხადება აღარ არის აქტიური ან ფოტო არ აქვს. პოსტი არ შეცვლილა.",
  stale_version: "პოსტი ამასობაში შეიცვალა. გადახედე და თავიდან სცადე.",
  post_already_publishing: "ეს პოსტი უკვე ქვეყნდება ან გამოქვეყნდა, ამიტომ აღარ იცვლება.",
  post_not_editable: "ეს პოსტი გაუქმებულია და აღარ იცვლება.",
  kill_switch_active: "აგენტები გაჩერებულია (Kill switch). ჩასასწორებლად ჯერ ჩართე AI მარკეტინგის გვერდზე.",
  caption_length: "ტექსტი უნდა იყოს 1-დან 2200 სიმბოლომდე.", no_enabled_platform: "Instagram და Facebook ორივე გამორთულია პარამეტრებში.",
}
const when = (iso: string) => new Intl.DateTimeFormat("ka-GE", { timeZone: "Asia/Tbilisi", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso))
const STATUS: Record<string, string> = { draft: "დრაფტი", qa_failed: "შემოწმება ვერ გაიარა", ready_for_review: "ელოდება დამტკიცებას", approved: "დამტკიცებული", scheduled: "დამტკიცებულია, რიგშია" }

type Item = { id: string; title: string; price: number | null; currency: string | null; city: string | null; cover_image_url: string | null; sale_type: string | null }
const COLUMNS = "id, title, price, currency, city, cover_image_url, sale_type"

export default async function EditSocialPostPage({ params, searchParams }: {
  params: Promise<{ postId: string }>
  searchParams: Promise<{ q?: string | string[]; ok?: string | string[]; error?: string | string[] }>
}) {
  const [{ postId }, query] = await Promise.all([params, searchParams])
  const text = (value?: string | string[]) => (typeof value === "string" ? value : "")
  const { supabase } = await requireAdminUser("/dashboard")
  if (!isUuid(postId)) notFound()
  const store = createSocialStore(currentSocialRuntime())
  if (!store) return <main className="ui-container ui-section"><p className="ui-card p-6 text-sm">AI მარკეტინგის ბაზა ამ გარემოში დაკავშირებული არ არის.</p></main>
  const post = await store.getPost(postId)
  if (!post || post.contentType === "story") notFound()
  const story = await store.getPostByKey(storyKey(post.idempotencyKey))
  const activeStory = story && !["rejected", "cancelled"].includes(story.status) ? story : null
  const editable = isEditablePost(post)
  const q = text(query.q).trim().slice(0, 80)

  let picked: Item[] = []
  let items: Item[] = []
  let loadFailed = false
  if (editable) {
    const picksResponse = await supabase.from("social_listing_picks").select("listing_id, mode, used_at").order("picked_at").limit(1000)
    const queue = (picksResponse.data ?? []).filter((pick) => pick.mode === "queued" && !pick.used_at).map((pick) => String(pick.listing_id)).slice(0, PAGE_SIZE)
    const blocked = new Set((picksResponse.data ?? []).filter((pick) => pick.mode === "blocked").map((pick) => String(pick.listing_id)))
    let list = supabase.from("listings").select(COLUMNS).eq("status", "active").not("cover_image_url", "is", null)
      .order("published_at", { ascending: false, nullsFirst: false }).limit(PAGE_SIZE)
    if (q) list = list.ilike("title", `%${q.replace(/[\\%_]/g, "\\$&")}%`)
    const [listResponse, queueResponse] = await Promise.all([
      list,
      queue.length && !q ? supabase.from("listings").select(COLUMNS).in("id", queue).eq("status", "active").not("cover_image_url", "is", null) : Promise.resolve({ data: [], error: null }),
    ])
    loadFailed = Boolean(picksResponse.error || listResponse.error || queueResponse.error)
    picked = ((queueResponse.data ?? []) as Item[]).sort((a, b) => queue.indexOf(a.id) - queue.indexOf(b.id))
    const shown = new Set(picked.map((item) => item.id))
    items = ((listResponse.data ?? []) as Item[]).filter((item) => !shown.has(item.id) && !blocked.has(item.id))
  }
  const ok = text(query.ok)
  const error = text(query.error)
  const issues = post.qualityReport?.issues.filter((issue) => issue.severity === "error") ?? []
  const identity = <><input type="hidden" name="postId" value={post.id} /><input type="hidden" name="version" value={post.version} /></>

  const grid = (list: Item[]) => (
    <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
      {list.map((item) => (
        <li key={item.id} className="overflow-hidden rounded-2xl border border-line bg-white has-[:checked]:ring-2 has-[:checked]:ring-brand">
          <label className="relative block cursor-pointer">
            <span className="block aspect-square bg-surface-alt"><SmartImage src={item.cover_image_url} alt="" wrapperClassName="h-full w-full" fallbackLabel="ფოტო არ არის" sizes="(min-width: 1280px) 17vw, (min-width: 768px) 25vw, 50vw" /></span>
            <input type="checkbox" name="listingId" value={item.id} aria-label={`არჩევა: ${item.title}`} className="absolute left-2 top-2 h-7 w-7 accent-brand" />
            <span className="block p-3 text-sm"><b className="line-clamp-2 text-text">{item.title}</b>
              <span className="text-text-soft">{item.sale_type === "gift" ? "უფასოდ" : `${item.price ?? "—"} ${item.currency === "GEL" ? "₾" : item.currency ?? ""}`} · {item.city || "—"}</span></span>
          </label>
        </li>
      ))}
    </ul>
  )

  return (
    <main className="ui-container ui-section space-y-4">
      <section className="ui-card p-5 sm:p-7">
        <Link href="/admin/social#content" className="text-sm font-bold underline">← კალენდარი</Link>
        <h1 className="mt-2 text-2xl font-black tracking-tight text-text sm:text-4xl">პოსტის ჩასწორება</h1>
        <p className="mt-2 text-sm text-text-soft">{when(post.scheduledFor)} · {STATUS[post.status] ?? "აღარ იცვლება"}</p>
        {ok ? <p role="status" className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{MESSAGE[ok] ?? "შენახულია."}</p> : null}
        {error ? <p role="alert" className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{MESSAGE[error] ?? "ვერ შესრულდა. გადაამოწმე პოსტი ქვემოთ და თავიდან სცადე."}</p> : null}
        {post.status === "ready_for_review" ? (
          <div className="mt-3 rounded-2xl border border-amber-500 bg-amber-50 p-4 text-sm text-amber-900">
            <b>დამტკიცების გარეშე ეს პოსტი არ გამოქვეყნდება.</b>
            <form action={approvePostAction} className="mt-3">{identity}<button className="ui-btn-primary">დამტკიცება{activeStory?.status === "ready_for_review" ? " (Story-სთან ერთად)" : ""}</button></form>
          </div>
        ) : null}
        {issues.length ? <ul role="alert" className="mt-3 space-y-1 text-sm text-red-700">{issues.map((issue) => <li key={issue.code + (issue.platform ?? "")}>{issue.message}</li>)}</ul> : null}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {post.platforms.map((platform) => <PlatformPreview key={platform} post={post} platform={platform} />)}
          {activeStory ? <StoryPreview post={activeStory} /> : null}
        </div>
      </section>

      {editable ? <>
        {post.status === "scheduled" || post.status === "approved" ? (
          <p className="rounded-2xl border border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-900">ეს პოსტი უკვე დამტკიცებულია. თუ შეცვლი, რიგიდან მოიხსნება და თავიდან დამტკიცება დასჭირდება.</p>
        ) : null}

        <section className="ui-card p-5">
          <h2 className="text-lg font-bold text-text">ტექსტი</h2>
          <form action={saveCaptionAction} className="mt-3">
            {identity}
            <textarea key={post.version} name="caption" aria-label="პოსტის ტექსტი" defaultValue={post.caption} maxLength={2200} rows={9} required className="w-full rounded-xl border border-line p-3 text-sm" />
            <p className="mt-1 text-xs text-text-soft">ჰეშთეგები და ბმული ავტომატურად ემატება.</p>
            <button className="ui-btn-secondary mt-3">ტექსტის შენახვა</button>
          </form>
        </section>

        <section className="ui-card p-5">
          <h2 className="text-lg font-bold text-text">ნივთის შეცვლა</h2>
          <p className="mt-1 text-sm leading-6 text-text-soft">მონიშნე 1 განცხადება ან 2-დან {MAX_POST_LISTINGS}-მდე „კვირის რჩეულებისთვის“. ტექსტი და სურათები თავიდან შეიქმნება, დრო იგივე დარჩება.</p>
          <form action={`/admin/social/edit/${post.id}`} className="mt-3 flex gap-2">
            <input name="q" defaultValue={q} aria-label="ძებნა სათაურით" placeholder="ძებნა სათაურით" className="ui-input min-w-0 flex-1" />
            <button className="ui-btn-secondary">ძებნა</button>
          </form>
          {loadFailed ? <p role="alert" className="mt-3 text-sm text-red-700">განცხადებები სრულად ვერ ჩაიტვირთა. განაახლე გვერდი.</p> : null}
          <form key={`${post.version}:${q}`} action={replaceListingsAction}>
            {identity}
            {picked.length ? <><h3 className="mt-4 text-sm font-bold text-text">შენი არჩეული (რიგში)</h3>{grid(picked)}<h3 className="mt-5 text-sm font-bold text-text">სხვა განცხადებები</h3></> : null}
            {items.length ? grid(items) : <p className="mt-4 text-sm text-text-soft">განცხადება ვერ მოიძებნა.</p>}
            <div className="sticky bottom-0 z-20 mt-4 rounded-t-2xl border border-line bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.12)]">
              <button className="ui-btn-primary w-full sm:w-auto">მონიშნული ჩავსვა ამ პოსტში</button>
            </div>
          </form>
        </section>

        <details className="ui-card p-5">
          <summary className="cursor-pointer text-sm font-bold text-text">პოსტის გაუქმება</summary>
          <p className="mt-2 text-sm text-text-soft">პოსტი და მისი Story გეგმიდან ამოვა და არ გამოქვეყნდება. უკან დაბრუნება ვერ მოხერხდება.</p>
          <form action={cancelPostAction} className="mt-3">{identity}<button className="rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm font-bold text-red-700">გაუქმება</button></form>
        </details>
      </> : null}
    </main>
  )
}
