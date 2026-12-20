// @vitest-environment node
/** Runs the real migration and the real boost functions in PGlite. */
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { beforeEach, describe, expect, it } from "vitest"

const read = (name: string) => readFileSync(`supabase/migrations/${name}`, "utf8")
const MIGRATION = read("20261220120000_admin_gift_boosts_and_social_picks.sql")
const ADMIN = "11111111-1111-4111-8111-111111111111"
const SELLER = "22222222-2222-4222-8222-222222222222"
const BAD_SELLER = "33333333-3333-4333-8333-333333333333"
const L = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${n}`

function slice(sql: string, start: string, end: string) {
  const from = sql.toLowerCase().indexOf(start.toLowerCase())
  if (from < 0) throw new Error(`missing ${start}`)
  return sql.slice(from, sql.indexOf(end, from) + end.length)
}

let db: PGlite
async function as(user: string | null, role: "authenticated" | "anon" | "service_role" = "authenticated") {
  await db.exec(`reset role; select set_config('test.uid', '${user ?? ""}', false); set role ${role};`)
}
async function root<T>(sql: string) {
  await db.exec("reset role")
  return (await db.query<T>(sql)).rows
}
const gift = (ids: string[], product = "vip_7d", weeks = 1) =>
  db.query<{ r: { granted: number; skipped: number } }>("select public.admin_gift_listing_boosts($1::uuid[], $2, $3) r", [ids, product, weeks]).then((x) => x.rows[0].r)
const state = async (id: string) => (await root<Record<string, unknown> & { vip_days: number | null }>(
  `select is_vip, promoted_until, featured_until, home_banner_until, round(extract(epoch from vip_until - now()) / 86400)::int vip_days from listings where id='${id}'`))[0]

beforeEach(async () => {
  db = new PGlite()
  const snapshots = read("20260920215755_snapshot_boost_order_terms.sql")
  const pricing = read("20261106090000_growth_pricing_launch_phase.sql")
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; create schema auth;
    grant usage on schema public, auth to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table profiles(id uuid primary key, is_admin boolean default false, is_suspended boolean default false);
    create table listings(id uuid primary key, seller_id uuid not null, status text not null default 'active', cover_image_url text default 'https://x/y.jpg',
      is_vip boolean default false, vip_until timestamptz, promoted_until timestamptz, featured_until timestamptz,
      featured_slot integer, home_banner_until timestamptz, home_banner_slot integer);
    create table listing_boost_products(id text primary key, placement text not null, duration_days integer not null, currency text default 'GEL', is_active boolean default true);
    create table listing_boost_orders(id uuid primary key default gen_random_uuid(), listing_id uuid not null, seller_id uuid not null, product_id text not null,
      status text not null, payment_method text, payment_provider text, amount numeric, currency text, notes text, provider_status text, provider_result_code text,
      starts_at timestamptz, ends_at timestamptz, approved_at timestamptz, reviewed_by uuid, paid_at timestamptz, placement_slot integer, cancelled_at timestamptz,
      failure_reason text, placement_snapshot text, duration_days_snapshot integer, created_at timestamptz default now(), constraint listing_boost_orders_payment_method_check check (true));
    create unique index one_pending on listing_boost_orders(listing_id, seller_id, product_id) where status in ('pending_payment','under_review','approved');
    create table listing_boost_order_events(id bigserial primary key, order_id uuid, seller_id uuid, source text, event_type text, provider_status text, provider_result_code text, message text, payload jsonb);
    create table admin_audit_log(id uuid primary key default gen_random_uuid(), actor_id uuid, action text, target_listing_id uuid, target_user_id uuid, note text, metadata jsonb, constraint admin_audit_log_action_check check (true));
    create table social_control(singleton boolean primary key default true);
    insert into social_control default values;
    create function public.is_current_user_admin() returns boolean language sql stable as $$ select exists(select 1 from public.profiles where id = auth.uid() and is_admin) $$;
    grant select on profiles to authenticated;
    insert into profiles values ('${ADMIN}', true, false), ('${SELLER}', false, false), ('${BAD_SELLER}', false, true);
    insert into listing_boost_products(id, placement, duration_days) values ('vip_7d','vip',7),('promoted_7d','promoted',7),('combo_7d','combo',7),('home_banner_7d','banner_home',7);
    insert into listing_boost_products(id, placement, duration_days, is_active) values ('featured_home_7d','featured_home',7,false);
    insert into listings(id, seller_id) select ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa'||n)::uuid, '${SELLER}' from generate_series(1,4) n;
    insert into listings(id, seller_id, status) values ('${L(5)}','${SELLER}','sold');
    insert into listings(id, seller_id) values ('${L(6)}','${BAD_SELLER}');
  `)
  await db.exec(slice(snapshots, "create or replace function private.set_boost_order_product_snapshot", "$$;"))
  await db.exec("create trigger snap before insert on listing_boost_orders for each row execute function private.set_boost_order_product_snapshot()")
  await db.exec(slice(snapshots, "create or replace function private.reconcile_listing_boost_state", "$$;"))
  await db.exec(slice(pricing, "CREATE OR REPLACE FUNCTION public.activate_listing_boost_order", "$function$;"))
  await db.exec("revoke all on function public.activate_listing_boost_order(uuid,uuid,integer,text) from public")
  await db.exec(MIGRATION)
})

const paidOrder = (listing: string, days: number) => db.exec(`reset role;
  insert into listing_boost_orders(listing_id, seller_id, product_id, status, payment_method, payment_provider, amount, currency, ends_at, paid_at, provider_status)
  values ('${listing}','${SELLER}','vip_7d','active','flitt','flitt',9.9,'GEL', now() + interval '${days} days', now(), 'approved');
  update listings set is_vip = true, vip_until = now() + interval '${days} days' where id='${listing}';`)

describe("free packages from the admin", () => {
  it("rejects anonymous, ordinary and signed-out callers", async () => {
    await as(null, "anon")
    await expect(gift([L(1)])).rejects.toThrow(/permission denied/)
    await as(null)
    await expect(gift([L(1)])).rejects.toThrow("not_authenticated")
    await as(SELLER)
    await expect(gift([L(1)])).rejects.toThrow("not_authorized")
    await expect(db.query("select public.admin_remove_free_boost($1, 'vip_7d')", [L(1)])).rejects.toThrow("not_authorized")
    await expect(db.query("select public.admin_set_social_picks($1::uuid[], 'queued')", [[L(1)]])).rejects.toThrow("not_authorized")
    expect((await state(L(1))).is_vip).toBe(false)
  })

  it("gives VIP in bulk, skips unusable listings and records zero-price orders", async () => {
    await as(ADMIN)
    expect(await gift([L(1), L(2), L(2), L(5), L(6)])).toEqual({ granted: 2, skipped: 2 })
    expect(await state(L(1))).toMatchObject({ is_vip: true, vip_days: 7, promoted_until: null })
    expect((await state(L(5))).is_vip).toBe(false)
    const orders = await root<{ amount: string; paid_at: null; status: string }>("select amount, paid_at, status from listing_boost_orders")
    expect(orders).toHaveLength(2)
    for (const order of orders) expect(order).toMatchObject({ amount: "0", paid_at: null, status: "active" })
    expect(await root("select 1 from admin_audit_log where action='listing.boost_gift'")).toHaveLength(2)
  })

  it("supports several weeks for VIP and VIP MAX, and the banner", async () => {
    await as(ADMIN)
    await gift([L(1)], "vip_7d", 4)
    await gift([L(2)], "combo_7d", 2)
    await gift([L(3)], "home_banner_7d")
    expect((await state(L(1))).vip_days).toBe(28)
    const combo = await state(L(2))
    expect(combo.vip_days).toBe(14)
    expect(combo.promoted_until).toEqual(combo.featured_until)
    expect(combo.promoted_until).not.toBeNull()
    const banner = await state(L(3))
    expect(banner.home_banner_until).not.toBeNull()
    expect(banner.is_vip).toBe(false)
  })

  it("does not add the gift twice on a double click", async () => {
    await as(ADMIN)
    await gift([L(1)])
    expect(await gift([L(1)])).toEqual({ granted: 0, skipped: 1 })
    expect((await state(L(1))).vip_days).toBe(7)
  })

  it("rejects disabled products and bad durations", async () => {
    await as(ADMIN)
    await expect(gift([L(1)], "featured_home_7d")).rejects.toThrow("invalid_product")
    await expect(gift([L(1)], "vip_7d", 5)).rejects.toThrow("invalid_weeks")
    await expect(gift([])).rejects.toThrow("invalid_listings")
  })

  it("can never carry money: the gift method is always zero and unpaid", async () => {
    await expect(root(`insert into listing_boost_orders(listing_id,seller_id,product_id,status,payment_method,amount) values ('${L(1)}','${SELLER}','vip_7d','approved','admin_gift',5)`)).rejects.toThrow(/admin_gift_is_free/)
  })

  it("removes a free package but never a paid one", async () => {
    await paidOrder(L(1), 3)
    await as(ADMIN)
    await expect(db.query("select public.admin_remove_free_boost($1, 'vip_7d')", [L(1)])).rejects.toThrow("free_boost_not_found")
    await gift([L(1)], "vip_7d", 2)
    expect((await state(L(1))).vip_days).toBe(17) // added after the paid period, not instead of it
    await as(ADMIN)
    await db.query("select public.admin_remove_free_boost($1, 'vip_7d')", [L(1)])
    expect(await state(L(1))).toMatchObject({ is_vip: true, vip_days: 3 })
    await as(ADMIN)
    await gift([L(2)])
    await as(ADMIN)
    await db.query("select public.admin_remove_free_boost($1, 'vip_7d')", [L(2)])
    expect(await state(L(2))).toMatchObject({ is_vip: false, vip_days: null })
  })

  it("leaves a listing with an open unpaid order alone", async () => {
    await root(`insert into listing_boost_orders(listing_id,seller_id,product_id,status,payment_method,payment_provider,amount) values ('${L(1)}','${SELLER}','vip_7d','pending_payment','flitt','flitt',9.9)`)
    await as(ADMIN)
    expect(await gift([L(1)])).toEqual({ granted: 0, skipped: 1 })
  })
})

describe("choices for social posts", () => {
  const set = (ids: string[], mode: string) => db.query<{ n: number }>("select public.admin_set_social_picks($1::uuid[], $2) n", [ids, mode]).then((x) => x.rows[0].n)
  const picks = () => root<{ listing_id: string; mode: string; used_at: string | null }>("select listing_id, mode, used_at from social_listing_picks order by picked_at, listing_id")

  it("queues active listings only, blocks, re-queues used ones and clears", async () => {
    await as(ADMIN)
    expect(await set([L(1), L(5)], "queued")).toBe(1)
    await as(ADMIN)
    await set([L(2)], "blocked")
    expect((await picks()).map((p) => [p.listing_id, p.mode])).toEqual([[L(1), "queued"], [L(2), "blocked"]])
    await root(`update social_listing_picks set used_at = now() where listing_id='${L(1)}'`)
    await as(ADMIN)
    await set([L(1)], "queued")
    expect((await picks()).find((p) => p.listing_id === L(1))?.used_at).toBeNull()
    await as(ADMIN)
    await set([L(1), L(2)], "clear")
    expect(await picks()).toEqual([])
    await as(ADMIN)
    await expect(set([L(1)], "anything")).rejects.toThrow("invalid_mode")
  })

  it("is readable by admins only and not writable by clients", async () => {
    await as(ADMIN)
    await set([L(1)], "queued")
    expect((await db.query("select * from social_listing_picks")).rows).toHaveLength(1)
    await expect(db.query("delete from social_listing_picks")).rejects.toThrow(/permission denied/)
    await as(SELLER)
    expect((await db.query("select * from social_listing_picks")).rows).toHaveLength(0)
    await as(null, "anon")
    await expect(db.query("select * from social_listing_picks")).rejects.toThrow(/permission denied/)
  })

  it("keeps automatic filling on by default", async () => {
    expect(await root("select picks_only from social_control")).toEqual([{ picks_only: false }])
  })
})
