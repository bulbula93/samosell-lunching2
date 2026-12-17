// @vitest-environment node
import { PGlite } from "@electric-sql/pglite"
import { readFileSync } from "node:fs"
import { afterAll, beforeEach, expect, it } from "vitest"

const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`
const seller = id(1), buyer = id(2), other = id(3), listing = id(4), chat = id(5)
const MIGRATION = readFileSync("supabase/migrations/20261217140000_offers_and_interest_alerts.sql", "utf8")
const PHASE12 = readFileSync("supabase/migrations/20260831062649_harden_chat_commerce_authorization_phase_12.sql", "utf8")
let db: PGlite

async function as<T = Record<string, unknown>>(uid: string, sql: string, role = "authenticated") {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${uid}',false)`)
  try { return (await db.query<T>(sql)).rows } finally { await db.exec("reset role") }
}
const rows = async <T = Record<string, unknown>>(sql: string) => (await db.query<T>(sql)).rows
const notes = (type: string) => rows<{ user_id: string; actor_id: string | null; event_key: string; href: string; body: string }>(`select * from notifications where type='${type}'`)

beforeEach(async () => {
  await db?.close()
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to authenticated,anon;
    create table profiles(id uuid primary key,full_name text,username text,is_suspended boolean not null default false);
    create table listings(id uuid primary key,seller_id uuid references profiles,title text,slug text,public_id text,price numeric,currency text default 'GEL',
      sale_type text default 'sell',status text,published_at timestamptz,favorites_count int default 0,
      reserved_for_user_id uuid,reserved_at timestamptz,sold_to_user_id uuid);
    create table favorites(id uuid primary key default gen_random_uuid(),user_id uuid,listing_id uuid,unique(user_id,listing_id));
    alter table favorites enable row level security;
    create policy own on favorites for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
    grant select,insert,delete on favorites to authenticated;
    create table user_blocks(blocker_id uuid,blocked_id uuid);
    create table user_follows(follower_id uuid,following_id uuid);
    create table chats(id uuid primary key default gen_random_uuid(),listing_id uuid,buyer_id uuid,seller_id uuid,buyer_last_read_at timestamptz,
      buyer_archived_at timestamptz,unique(listing_id,buyer_id,seller_id));
    create table messages(id uuid primary key default gen_random_uuid(),chat_id uuid,sender_id uuid,body text);
    create table chat_offers(id uuid primary key default gen_random_uuid(),chat_id uuid,listing_id uuid,buyer_id uuid,seller_id uuid,amount numeric,
      currency text,status text default 'pending',responded_at timestamptz,created_at timestamptz default now());
    create unique index one_pending on chat_offers(chat_id) where status='pending';
    create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text,title text,body text,href text check(href like '/%'),
      actor_id uuid,listing_id uuid,chat_id uuid,event_key text unique not null,metadata jsonb not null default '{}',created_at timestamptz default now());
    create table push_subscriptions(id uuid,user_id uuid,is_active boolean);
    create table push_deliveries(notification_id uuid,subscription_id uuid,unique(notification_id,subscription_id));
    create function request_push_dispatch() returns bigint language sql as 'select null::bigint';
    insert into profiles(id,full_name,username) values('${seller}','ნინო','nino'),('${buyer}','გია','gia'),('${other}','ანა','ana');
    insert into listings(id,seller_id,title,slug,public_id,price,status,published_at,favorites_count) values('${listing}','${seller}','კაბა','kaba','SS-1',100,'active',now(),1);
    insert into chats(id,listing_id,buyer_id,seller_id) values('${chat}','${listing}','${buyer}','${seller}');
  `)
  await db.exec(PHASE12)
  await db.exec(MIGRATION)
  await db.exec(MIGRATION) // must be re-runnable
  await db.exec("create trigger push after insert on notifications for each row execute function enqueue_notification_push()")
}, 60_000)
afterAll(async () => { await db?.close() })

const says = (sender: string) => db.exec(`insert into messages(chat_id,sender_id,body) values('${chat}','${sender}','x')`)

it("lets the seller offer only after the buyer wrote, and the buyer answer it", async () => {
  await expect(as(seller, `select create_seller_chat_offer('${chat}',80)`)).rejects.toThrow("offer_not_allowed")
  await says(buyer)
  await expect(as(buyer, `select create_seller_chat_offer('${chat}',80)`)).rejects.toThrow("offer_not_allowed")
  await expect(as(seller, `select create_seller_chat_offer('${chat}',101)`)).rejects.toThrow("invalid_offer_amount")
  await expect(as("", `select create_seller_chat_offer('${chat}',80)`, "anon")).rejects.toThrow(/permission denied/)
  await as(seller, `select create_seller_chat_offer('${chat}',80)`)
  await expect(as(seller, `select create_seller_chat_offer('${chat}',79)`)).rejects.toThrow("offer_rate_limited")
  const [offer] = await rows<{ id: string }>("select id from chat_offers")
  for (const actor of [seller, other]) {
    await expect(as(actor, `select respond_chat_offer('${offer.id}','accept')`)).rejects.toThrow("offer_not_found")
  }
  await as(buyer, `select respond_chat_offer('${offer.id}','accept')`)
  expect((await rows("select status,reserved_for_user_id from listings"))[0]).toEqual({ status: "reserved", reserved_for_user_id: buyer })
  expect((await notes("offer_accepted"))[0]).toMatchObject({ user_id: seller, actor_id: buyer })
})

it("keeps buyer offers answered by the seller only", async () => {
  await says(buyer)
  await as(buyer, `select create_chat_offer('${chat}',70)`)
  const [offer] = await rows<{ id: string }>("select id from chat_offers")
  await expect(as(buyer, `select respond_chat_offer('${offer.id}','accept')`)).rejects.toThrow("offer_not_found")
  await as(seller, `select respond_chat_offer('${offer.id}','reject')`)
  expect((await notes("offer_rejected"))[0]).toMatchObject({ user_id: buyer, actor_id: seller })
})

it("replaces a pending buyer offer with the seller's counter-offer", async () => {
  await says(buyer)
  await as(buyer, `select create_chat_offer('${chat}',70)`)
  await as(seller, `select create_seller_chat_offer('${chat}',85)`)
  expect(await rows("select initiated_by,status from chat_offers order by amount")).toEqual([
    { initiated_by: "buyer", status: "withdrawn" }, { initiated_by: "seller", status: "pending" },
  ])
})

it("alerts the seller once a day without revealing who favourited", async () => {
  for (const uid of [buyer, other]) await as(uid, `insert into favorites(user_id,listing_id) values('${uid}','${listing}')`)
  await as(buyer, `delete from favorites`)
  await as(buyer, `insert into favorites(user_id,listing_id) values('${buyer}','${listing}')`)
  const list = await notes("listing_favorited")
  expect(list).toHaveLength(1)
  expect(list[0]).toMatchObject({ user_id: seller, actor_id: null, href: "/dashboard/listings?q=SS-1" })
  expect(JSON.stringify(list[0])).not.toContain(buyer)
})

it("does not alert for own, blocked or inactive listings", async () => {
  await as(seller, `insert into favorites(user_id,listing_id) values('${seller}','${listing}')`)
  await db.exec(`insert into user_blocks values('${seller}','${buyer}')`)
  await as(buyer, `insert into favorites(user_id,listing_id) values('${buyer}','${listing}')`)
  await db.exec("update listings set status='archived'")
  await as(other, `insert into favorites(user_id,listing_id) values('${other}','${listing}')`)
  expect(await notes("listing_favorited")).toHaveLength(0)
})

it("sends one discount per favouriter and hides buyers from the seller", async () => {
  for (const uid of [buyer, other]) await as(uid, `insert into favorites(user_id,listing_id) values('${uid}','${listing}')`)
  expect(await as(seller, `select * from get_favorite_offer_counts(array['${listing}']::uuid[])`)).toEqual([{ listing_id: listing, candidate_count: 2 }])
  expect(await as(buyer, `select * from get_favorite_offer_counts(array['${listing}']::uuid[])`)).toEqual([])
  await expect(as(buyer, `select send_favorite_offers('${listing}',80)`)).rejects.toThrow("offer_not_allowed")
  for (const bad of ["100", "0", "-1", "0.001", "null"]) {
    await expect(as(seller, `select send_favorite_offers('${listing}',${bad})`)).rejects.toThrow("invalid_discount_amount")
  }
  expect((await as(seller, `select send_favorite_offers('${listing}',80) n`))[0].n).toBe(2)
  expect((await as(seller, `select send_favorite_offers('${listing}',70) n`))[0].n).toBe(0)
  expect(await notes("favorite_offer")).toHaveLength(2)
  expect(await as(seller, "select * from listing_favorite_offers")).toHaveLength(0)
  expect(await as(buyer, "select * from listing_favorite_offers")).toHaveLength(1)
  await expect(as(buyer, "update listing_favorite_offers set amount=1")).rejects.toThrow(/permission denied/)
  await expect(as(seller, `select * from private.favorite_offer_candidates('${listing}')`)).rejects.toThrow(/permission denied/)
})

async function favoriteOffer() {
  await as(buyer, `insert into favorites(user_id,listing_id) values('${buyer}','${listing}')`)
  await as(seller, `select send_favorite_offers('${listing}',80)`)
  return (await rows<{ id: string }>("select id from listing_favorite_offers"))[0].id
}

it("reserves the item once when a favouriter accepts", async () => {
  const offer = await favoriteOffer()
  await expect(as(other, `select respond_favorite_offer('${offer}','accept')`)).rejects.toThrow("offer_not_found")
  expect((await as(buyer, `select respond_favorite_offer('${offer}','accept') c`))[0].c).toBe(chat)
  await expect(as(buyer, `select respond_favorite_offer('${offer}','accept')`)).rejects.toThrow("offer_already_resolved")
  expect((await rows("select status,reserved_for_user_id from listings"))[0]).toEqual({ status: "reserved", reserved_for_user_id: buyer })
  expect(await rows("select amount::int a,status,initiated_by from chat_offers")).toEqual([{ a: 80, status: "accepted", initiated_by: "seller" }])
  expect(await notes("offer_accepted")).toHaveLength(1)
})

it("uses the lower public price, and refuses expired, blocked or unavailable offers", async () => {
  const offer = await favoriteOffer()
  const accept = () => as(buyer, `select respond_favorite_offer('${offer}','accept')`)
  await db.exec("update listing_favorite_offers set expires_at=now()-interval '1 second'")
  await expect(accept()).rejects.toThrow("offer_expired")
  await db.exec(`update listing_favorite_offers set expires_at=now()+interval '1 day'; insert into user_blocks values('${seller}','${buyer}')`)
  await expect(accept()).rejects.toThrow("conversation_blocked")
  await db.exec("delete from user_blocks; update listings set status='sold'")
  await expect(accept()).rejects.toThrow("listing_unavailable")
  await db.exec("update listings set status='active',price=60")
  await accept()
  expect((await rows("select amount::int a from chat_offers"))[0].a).toBe(60)
})

it("declines without opening a chat or telling the seller", async () => {
  const offer = await favoriteOffer()
  expect((await as(buyer, `select respond_favorite_offer('${offer}','decline') c`))[0].c).toBeNull()
  expect(await rows("select * from messages")).toHaveLength(0)
  expect(await notes("offer_rejected")).toHaveLength(0)
})

it("alerts followers on first publication only and throttles bulk uploads", async () => {
  await db.exec(`insert into user_follows values('${buyer}','${seller}'),('${other}','${seller}'); insert into user_blocks values('${other}','${seller}')`)
  const add = (n: number, status: string) => db.exec(`insert into listings(id,seller_id,title,slug,price,status,published_at)
    values('${id(n)}','${seller}','ნივთი ${n}','item-${n}',20,'${status}',${status === "active" ? "now()" : "null"})`)
  await add(6, "draft")
  expect(await notes("followed_seller_listing")).toHaveLength(0)
  await db.exec(`update listings set status='active',published_at=now() where id='${id(6)}'`)
  await add(7, "active")
  const list = await notes("followed_seller_listing")
  expect(list).toHaveLength(1)
  expect(list[0]).toMatchObject({ user_id: buyer, actor_id: seller, href: "/listing/item-6" })
  await db.exec("update notifications set created_at=now()-interval '4 hours'")
  await db.exec(`update listings set status='sold' where id='${id(6)}'; update listings set status='active' where id='${id(6)}'`)
  expect(await notes("followed_seller_listing")).toHaveLength(1)
  await add(8, "active")
  expect(await notes("followed_seller_listing")).toHaveLength(2)
})

it("never blocks a favourite or a publication when the alert fails, and pushes new types", async () => {
  await db.exec(`insert into push_subscriptions values('${id(9)}','${seller}',true); insert into user_follows values('${buyer}','${seller}')`)
  await as(buyer, `insert into favorites(user_id,listing_id) values('${buyer}','${listing}')`)
  expect(await rows("select * from push_deliveries")).toHaveLength(1)
  await db.exec("alter table notifications rename to notifications_gone")
  await as(other, `insert into favorites(user_id,listing_id) values('${other}','${listing}')`)
  await db.exec(`insert into listings(id,seller_id,title,slug,price,status) values('${id(6)}','${seller}','x','x',1,'active')`)
  expect(await rows("select * from favorites")).toHaveLength(2)
})
