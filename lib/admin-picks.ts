/** Pure helpers for /admin/picks — parsing and Georgian result messages, testable without a server. */
import { isUuid } from "@/lib/moderation"

export const PICK_PRODUCTS = [
  { id: "vip_7d", label: "VIP", hint: "VIP რიგი მთავარ გვერდზე" },
  { id: "promoted_7d", label: "TOP", hint: "უფრო მაღალი ადგილი კატალოგში" },
  { id: "combo_7d", label: "VIP MAX", hint: "VIP + TOP + დიდი კარუსელი" },
  { id: "home_banner_7d", label: "ბანერი", hint: "დიდი ბანერი მთავარ გვერდზე" },
] as const
export const PICK_WEEKS = [1, 2, 3, 4] as const
export const PICK_FILTERS = ["all", "promoted", "queued", "blocked"] as const
export const PICK_SORTS = ["new", "views"] as const
export type PickSort = (typeof PICK_SORTS)[number]
export type PickFilter = (typeof PICK_FILTERS)[number]
/** Same limit as the database functions. */
export const MAX_BULK = 50

export type PickCommand =
  | { kind: "gift"; listingIds: string[]; productId: string; weeks: number }
  | { kind: "social"; listingIds: string[]; mode: "queued" | "blocked" | "clear" }
  | { kind: "removeBoost"; listingId: string; productId: string }
  | { kind: "error"; code: string }

/**
 * One form serves the whole page. The pressed button says what to do:
 * "gift", "social:<mode>" act on the ticked listings; "social:<mode>:<id>" and "remove:<id>:<product>" on one card.
 */
export function parsePickCommand(formData: FormData): PickCommand {
  const [verb, a, b] = String(formData.get("command") ?? "").split(":")
  const ticked = [...new Set(formData.getAll("listingId").map(String))]
  const known = (id: string) => PICK_PRODUCTS.some((p) => p.id === id)
  if (verb === "remove") {
    return isUuid(a ?? "") && known(b ?? "") ? { kind: "removeBoost", listingId: a, productId: b } : { kind: "error", code: "invalid_input" }
  }
  const listingIds = verb === "social" && b ? [b] : ticked
  if (listingIds.length === 0) return { kind: "error", code: "nothing_selected" }
  if (listingIds.length > MAX_BULK || !listingIds.every(isUuid)) return { kind: "error", code: "invalid_input" }
  if (verb === "gift") {
    const productId = String(formData.get("productId") ?? "")
    const weeks = Number(formData.get("weeks"))
    if (!known(productId) || !(PICK_WEEKS as readonly number[]).includes(weeks)) return { kind: "error", code: "invalid_input" }
    return { kind: "gift", listingIds, productId, weeks }
  }
  if (verb === "social" && (a === "queued" || a === "blocked" || a === "clear")) return { kind: "social", listingIds, mode: a }
  return { kind: "error", code: "invalid_input" }
}

/** Only these local paths are ever used as a redirect target. */
export function picksPath(params: { q?: string; filter?: string; sort?: string; page?: number; ok?: string; error?: string }) {
  const search = new URLSearchParams()
  if (params.q) search.set("q", params.q)
  if (params.filter && params.filter !== "all" && (PICK_FILTERS as readonly string[]).includes(params.filter)) search.set("filter", params.filter)
  if (params.sort === "views") search.set("sort", "views")
  if (params.page && Number.isInteger(params.page) && params.page > 1) search.set("page", String(params.page))
  if (params.ok) search.set("ok", params.ok)
  if (params.error) search.set("error", params.error)
  const query = search.toString()
  return query ? `/admin/picks?${query}` : "/admin/picks"
}

/** Ids of one page, most viewed first; equal counts keep the incoming (newest first) order. */
export function pageByViews(ids: string[], views: Map<string, number>, page: number, pageSize: number) {
  return [...ids].sort((a, b) => (views.get(b) ?? 0) - (views.get(a) ?? 0)).slice((page - 1) * pageSize, page * pageSize)
}

export function pickResultText(code: string) {
  const gift = /^gift_(\d+)_(\d+)$/.exec(code)
  if (gift) {
    const skipped = gift[2] === "0" ? "" : ` გამოტოვებულია ${gift[2]}: განცხადება აქტიური აღარ არის, ფოტო აკლია, გამყიდველი შეზღუდულია, იგივე პაკეტზე გადაუხდელი შეკვეთა აქვს ან პაკეტი ახლახან მიეცა.`
    return gift[1] === "0" ? `პაკეტი არცერთს მიეცა.${skipped}` : `უფასო პაკეტი მიეცა ${gift[1]} განცხადებას.${skipped}`
  }
  const social = /^social_(queued|blocked|clear)_(\d+)$/.exec(code)
  if (social) {
    if (social[1] === "queued") return `${social[2]} განცხადება ჩადგა სოციალური პოსტების რიგში.`
    if (social[1] === "blocked") return `${social[2]} განცხადებას AI ახალ პოსტებში აღარ გამოიყენებს.`
    return `${social[2]} განცხადებას შენი არჩევანი მოეხსნა.`
  }
  switch (code) {
    case "removed": return "უფასო პაკეტი მოიხსნა."
    case "selection_saved": return "შენახულია."
    case "nothing_selected": return "ჯერ მონიშნე განცხადება."
    case "free_boost_not_found": return "უფასო პაკეტი ვერ მოიძებნა. ფასიანი პაკეტი აქედან არ იხსნება."
    case "invalid_product": return "ეს პაკეტი ახლა გამორთულია."
    case "not_authorized": return "ამ მოქმედებისთვის ადმინისტრატორის უფლებაა საჭირო."
    case "social_unavailable": return "AI მარკეტინგი ამ გარემოში მიუწვდომელია."
    default: return "მოქმედება ვერ შესრულდა."
  }
}
