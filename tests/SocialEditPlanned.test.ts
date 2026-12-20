// @vitest-environment node
/** Editing posts that are already planned or approved: swap the listing, edit text, cancel. */
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { MediaPrepareError } from "@/lib/social/media"
import { approvePostAndStory, cancelPlannedPost, editPostCaption, replacePostListings, runPlanningCycle } from "@/lib/social/orchestrator"
import { resolveSocialRuntime } from "@/lib/social/runtime"
import { MemorySocialStore } from "@/lib/social/store"
import { runPublishTick } from "@/lib/social/worker"
import type { CandidateListing } from "@/lib/social/types"

const ADMIN = "11111111-1111-4111-8111-111111111111"
const HOST = "https://lxsvjzbiuewgwpajqrwr.supabase.co/storage/v1/object/public"
const item = (n: number, isGift = false): CandidateListing => ({ id: `item-${n}`, slug: `item-${n}`, title: `ნივთი ნომერი ${n}`, brand: null, category: "კაბა", priceGel: isGift ? 0 : 20 + n, city: "თბილისი", imageUrl: `${HOST}/listing-images/${n}.webp`, isGift })

async function setup() {
  let now = new Date("2026-12-24T08:20:00Z")
  const store = new MemorySocialStore(() => now, { killSwitch: false, storiesEnabled: true })
  store.listings = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => item(n)).concat(item(10, true))
  const prepareMedia = vi.fn(async (urls: string[]) => urls.map((url) => url.replace(".webp", ".jpg")))
  const prepareStory = vi.fn(async (l: { id: string }) => `${HOST}/social-media/story-${l.id}.jpg`)
  const ctx = { store, runtime: resolveSocialRuntime({ VERCEL_ENV: "preview" }), now: () => now, prepareMedia, prepareStory }
  await runPlanningCycle(ctx, { target: "next" })
  const all = () => [...store.posts.values()]
  const monday = all().find((p) => p.idempotencyKey === "plan:2026-12-28:0:featured_listing")!
  const get = (id: string) => store.posts.get(id)!
  const storyOf = (key: string) => all().find((p) => p.idempotencyKey === `${key}:story`)
  return { store, ctx, monday, get, storyOf, all, prepareMedia, prepareStory, advance: (iso: string) => { now = new Date(iso) } }
}

describe("replacing the listing of a planned post", () => {
  it("an approved post is swapped with its Story, needs approval again and then really publishes the new item", async () => {
    const t = await setup()
    await approvePostAndStory(t.ctx, t.monday.id, t.monday.version, ADMIN)
    expect(t.get(t.monday.id).status).toBe("scheduled")
    t.store.picks = [{ listingId: "item-9", mode: "queued", usedAt: null }]

    const r = await replacePostListings(t.ctx, t.monday.id, t.get(t.monday.id).version, ["item-9"], ADMIN)
    expect(r.feed).toMatchObject({ status: "ready_for_review", listingId: "item-9", pillar: "featured_listing", scheduledFor: t.monday.scheduledFor })
    expect(r.feed.caption).toContain("ნივთი ნომერი 9")
    expect(r.feed.mediaUrls).toEqual([`${HOST}/listing-images/9.jpg`])
    expect(r.story).toMatchObject({ status: "ready_for_review", listingId: "item-9", mediaUrls: [`${HOST}/social-media/story-item-9.jpg`] })
    expect(t.store.picks[0].usedAt).not.toBeNull()

    // Not approved yet: nothing may go out.
    t.advance("2026-12-28T18:10:00Z")
    expect(await t.store.claimJobs(5, 60)).toEqual([])
    await approvePostAndStory(t.ctx, t.monday.id, r.feed.version, ADMIN)
    const jobs = [...t.store.jobs.values()].filter((j) => j.postId === t.monday.id)
    expect(jobs.map((j) => [j.platform, j.status, j.postVersion])).toEqual([["instagram", "queued", r.feed.version], ["facebook", "queued", r.feed.version]])
    const tick = await runPublishTick({ store: t.store, runtime: t.ctx.runtime, maxJobs: 5, now: () => Date.parse("2026-12-28T18:10:00Z") })
    expect(tick.completed).toBe(4)
    expect(t.get(t.monday.id).status).toBe("published")
  })
  it("several listings make a roundup and the old Story is cancelled", async () => {
    const t = await setup()
    await approvePostAndStory(t.ctx, t.monday.id, t.monday.version, ADMIN)
    const r = await replacePostListings(t.ctx, t.monday.id, t.get(t.monday.id).version, ["item-7", "item-8", "item-9"], ADMIN)
    expect(r.feed).toMatchObject({ contentType: "carousel", pillar: "category_roundup", listingId: null })
    expect(r.feed.mediaUrls).toHaveLength(3)
    expect(t.storyOf(t.monday.idempotencyKey)?.status).toBe("cancelled")
    expect(t.store.jobs.size).toBe(0)
  })
  it("turns a general post into a listing post with a new Story", async () => {
    const t = await setup()
    const trust = t.all().find((p) => p.pillar === "trust")!
    const r = await replacePostListings(t.ctx, trust.id, trust.version, ["item-10"], ADMIN)
    expect(r.feed).toMatchObject({ pillar: "giveaway", listingId: "item-10", status: "ready_for_review" })
    expect(t.storyOf(trust.idempotencyKey)?.listingId).toBe("item-10")
  })
  it("leaves the approved post untouched when the image, item or version is wrong", async () => {
    const t = await setup()
    await approvePostAndStory(t.ctx, t.monday.id, t.monday.version, ADMIN)
    const before = JSON.stringify([t.get(t.monday.id), t.storyOf(t.monday.idempotencyKey), [...t.store.jobs.values()]])
    const v = t.get(t.monday.id).version
    await expect(replacePostListings(t.ctx, t.monday.id, v, ["gone"], ADMIN)).rejects.toMatchObject({ code: "listing_unavailable" })
    await expect(replacePostListings(t.ctx, t.monday.id, v + 1, ["item-9"], ADMIN)).rejects.toMatchObject({ code: "stale_version" })
    await expect(replacePostListings(t.ctx, t.monday.id, v, ["item-1", "item-2", "item-3", "item-4", "item-5"], ADMIN)).rejects.toMatchObject({ code: "invalid_listing_count" })
    t.prepareStory.mockRejectedValueOnce(new MediaPrepareError("story_render_failed"))
    await expect(replacePostListings(t.ctx, t.monday.id, v, ["item-9"], ADMIN)).rejects.toMatchObject({ code: "story_render_failed" })
    expect(JSON.stringify([t.get(t.monday.id), t.storyOf(t.monday.idempotencyKey), [...t.store.jobs.values()]])).toBe(before)
  })
  it("refuses once publishing has started", async () => {
    const t = await setup()
    await approvePostAndStory(t.ctx, t.monday.id, t.monday.version, ADMIN)
    t.advance("2026-12-28T17:06:00Z")
    await t.store.claimJobs(1, 60)
    await expect(replacePostListings(t.ctx, t.monday.id, t.get(t.monday.id).version, ["item-9"], ADMIN)).rejects.toMatchObject({ code: "post_already_publishing" })
    await expect(cancelPlannedPost(t.ctx, t.monday.id, t.get(t.monday.id).version, ADMIN)).rejects.toMatchObject({ code: "post_already_publishing" })
  })
})

describe("editing text and cancelling", () => {
  it("edits an approved post and asks for approval again; saving the same text keeps the approval", async () => {
    const t = await setup()
    await approvePostAndStory(t.ctx, t.monday.id, t.monday.version, ADMIN)
    const v = t.get(t.monday.id).version
    expect((await editPostCaption(t.ctx, t.monday.id, v, t.monday.caption, ADMIN)).status).toBe("scheduled")
    const edited = await editPostCaption(t.ctx, t.monday.id, v, "ახალი ტექსტი ამ ლამაზი ნივთისთვის", ADMIN)
    expect(edited).toMatchObject({ status: "ready_for_review", caption: "ახალი ტექსტი ამ ლამაზი ნივთისთვის" })
    expect([...t.store.jobs.values()].filter((j) => j.postId === t.monday.id)).toEqual([])
  })
  it("cancels the post with its Story", async () => {
    const t = await setup()
    await approvePostAndStory(t.ctx, t.monday.id, t.monday.version, ADMIN)
    await cancelPlannedPost(t.ctx, t.monday.id, t.get(t.monday.id).version, ADMIN)
    expect([t.get(t.monday.id).status, t.storyOf(t.monday.idempotencyKey)?.status]).toEqual(["cancelled", "cancelled"])
    expect(t.store.jobs.size).toBe(0)
  })
})

describe("social_unschedule_post (real SQL)", () => {
  let db: PGlite
  const svc = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => { await db.exec("set role service_role"); try { return (await db.query<T>(sql, params)).rows } finally { await db.exec("reset role") } }
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$; create table public.profiles(id uuid primary key, is_admin boolean);
      grant usage on schema public to anon, authenticated, service_role;`)
    await db.exec(readFileSync("supabase/qa/social_media_agent_os_v1.sql", "utf8"))
    await db.exec(readFileSync("supabase/migrations/20261107010000_social_stories.sql", "utf8"))
    await db.exec(readFileSync("supabase/migrations/20261220150000_social_unschedule_post.sql", "utf8"))
  }, 30000)
  afterAll(async () => { await db?.close() })
  beforeEach(async () => { await db.exec("delete from social_publish_jobs; delete from social_approvals; delete from social_posts; update social_control set kill_switch=false") })

  const approve = async (id: string, version: number) => {
    await svc("update social_posts set quality_passed=true, status='ready_for_review' where id=$1", [id])
    await svc("insert into social_approvals(post_id,post_version) values ($1,$2)", [id, version])
    await svc("select social_decide_approval($1,$2,true,$3)", [id, version, ADMIN])
    return (await svc<{ n: number }>("select social_enqueue_publish($1,'dry_run') n", [id]))[0].n
  }
  const create = async () => {
    const [row] = await svc<{ id: string }>(`insert into social_posts (idempotency_key,pillar,caption,media_urls,platforms,scheduled_for,created_by_type,created_by)
      values ('k','trust','ტესტის ტექსტი','{https://samosell.ge/a.jpg}','{instagram,facebook}',now() - interval '1 minute','agent','creative') returning id`)
    await approve(row.id, 1)
    return row.id
  }

  it("frees the queue so the edited post is queued again after a new approval", async () => {
    const id = await create()
    expect((await svc<{ v: number }>("select social_unschedule_post($1,1) v", [id]))[0].v).toBe(2)
    expect((await svc("select status, version, quality_passed from social_posts"))[0]).toEqual({ status: "draft", version: 2, quality_passed: false })
    await svc("update social_posts set caption='სხვა ტექსტი', content_type='carousel' where id=$1", [id])
    expect(await approve(id, 3)).toBe(2)
    expect(await svc("select distinct post_version, status from social_publish_jobs")).toEqual([{ post_version: 3, status: "queued" }])
  })
  it("cancels, checks the version and refuses a post a worker has touched", async () => {
    const id = await create()
    await expect(svc("select social_unschedule_post($1,9)", [id])).rejects.toThrow("stale_version")
    await svc("select * from social_claim_publish_jobs(1,60)")
    await expect(svc("select social_unschedule_post($1,1)", [id])).rejects.toThrow("post_already_publishing")
    expect(await svc("select 1 from social_publish_jobs")).toHaveLength(2)
    await db.exec("update social_publish_jobs set status='queued', attempt=0, lease_token=null, leased_until=null")
    await svc("select social_unschedule_post($1,1,true)", [id])
    expect((await svc("select status from social_posts"))[0].status).toBe("cancelled")
    await expect(svc("select social_unschedule_post($1,2)", [id])).rejects.toThrow("post_not_editable")
  })
  it("is not callable by site users", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`)
      await expect(db.query("select social_unschedule_post($1,1)", [ADMIN])).rejects.toThrow(/permission denied/)
      await db.exec("reset role")
    }
  })
})
