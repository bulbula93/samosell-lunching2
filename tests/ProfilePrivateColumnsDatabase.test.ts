// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const migration = readFileSync("supabase/migrations/20261221150000_restrict_profile_private_columns.sql", "utf8")
const seller = "11111111-1111-4111-8111-111111111111"
const other = "22222222-2222-4222-8222-222222222222"
const admin = "33333333-3333-4333-8333-333333333333"
let db: PGlite

async function as<T>(role: "anon" | "authenticated" | "service_role", userId: string | null, sql: string) {
  await db.exec(`reset role; select set_config('test.uid', '${userId ?? ""}', false); set role ${role};`)
  try { return (await db.query<T>(sql)).rows } finally { await db.exec("reset role") }
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table public.profiles (
      id uuid primary key, username text unique, full_name text, avatar_url text, bio text, city text,
      is_seller_verified boolean default false, created_at timestamptz default now(), updated_at timestamptz default now(),
      is_admin boolean not null default false, seller_type text, store_logo_url text, store_banner_url text, store_phone text,
      store_whatsapp text, store_telegram text, store_instagram text, store_facebook text, store_website text, store_hours text,
      store_address text, store_map_url text, is_suspended boolean not null default false, tiktok_username text,
      tiktok_live_until timestamptz, store_hero jsonb
    );
    alter table public.profiles enable row level security;
    create policy "public can read profiles" on public.profiles for select to anon, authenticated using (true);
    create policy "users can insert own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
    create policy "users and admins can update profiles" on public.profiles for update to authenticated
      using (id = (select auth.uid()) or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin = true))
      with check (id = (select auth.uid()) or exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin = true));
    create view public.seller_trust_summary with (security_invoker = true) as select id, store_phone is not null as has_contact_channel from public.profiles;
    grant all on public.profiles, public.seller_trust_summary to anon, authenticated, service_role;
    insert into public.profiles (id, username, store_phone, is_admin) values
      ('${seller}', 'nino', '+995 555 00 00 01', false), ('${other}', 'gio', '+995 555 00 00 02', false), ('${admin}', 'admin', null, true);
  `)
  await db.exec(migration)
}, 30000)
afterAll(async () => { await db?.close() })

describe("Private profile columns", () => {
  it("hides phone numbers from visitors and from every signed-in user", async () => {
    await expect(as("anon", null, "select store_phone from public.profiles")).rejects.toThrow(/permission denied/)
    await expect(as("anon", null, "select id from public.profiles where store_phone like '+995%'")).rejects.toThrow(/permission denied/)
    await expect(as("anon", null, "select * from public.profiles")).rejects.toThrow(/permission denied/)
    await expect(as("authenticated", other, "select store_phone from public.profiles")).rejects.toThrow(/permission denied/)
    await expect(as("anon", null, "select is_admin from public.profiles")).rejects.toThrow(/permission denied/)
  })
  it("keeps public seller data and the server's phone access working", async () => {
    expect(await as("anon", null, "select id, username, is_suspended, store_hero from public.profiles")).toHaveLength(3)
    expect(await as("service_role", null, `select store_phone from public.profiles where id = '${seller}'`)).toEqual([{ store_phone: "+995 555 00 00 01" }])
  })
  it("lets the owner save the phone with an update but not with an upsert", async () => {
    // An upsert reads excluded.store_phone, so it needs the permission this migration removes.
    await expect(as("authenticated", seller, `insert into public.profiles (id, username, store_phone) values ('${seller}', 'nino', '+995 555 00 00 09')
      on conflict (id) do update set username = excluded.username, store_phone = excluded.store_phone returning id`)).rejects.toThrow(/permission denied/)
    expect(await as("authenticated", seller, `update public.profiles set store_phone = '+995 555 00 00 08' where id = '${seller}' returning id`)).toEqual([{ id: seller }])
    expect(await as("service_role", null, `select store_phone from public.profiles where id = '${seller}'`)).toEqual([{ store_phone: "+995 555 00 00 08" }])
  })
  it("keeps admin policies working and other users' profiles protected", async () => {
    expect(await as("authenticated", admin, `update public.profiles set is_suspended = true where id = '${other}' returning id`)).toEqual([{ id: other }])
    expect(await as("authenticated", other, `update public.profiles set full_name = 'x' where id = '${seller}' returning id`)).toEqual([])
  })
})
