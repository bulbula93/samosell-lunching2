// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { enforceListingCreateLimit } from "@/lib/rate-limit"

const before = readFileSync("supabase/migrations/20261010091227_allow_brand_create_rate_limit.sql", "utf8")
const migration = readFileSync("supabase/migrations/20261221190000_store_listing_create_limit.sql", "utf8")
const store = "11111111-1111-4111-8111-111111111111"
const person = "22222222-2222-4222-8222-222222222222"
const suspended = "33333333-3333-4333-8333-333333333333"
let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table public.profiles (id uuid primary key, seller_type text, is_suspended boolean not null default false);
    create table public.user_action_rate_limits (user_id uuid, action text, window_started_at timestamptz not null, hits integer not null, primary key (user_id, action));
    insert into public.profiles values ('${store}', 'store', false), ('${person}', 'individual', false), ('${suspended}', 'store', true);
  `)
  await db.exec(before)
  await db.exec(migration)
}, 30000)
beforeEach(async () => { await db.exec("delete from public.user_action_rate_limits") })
afterAll(async () => { await db?.close() })

async function consume(user: string, action: string, max: number, seconds = 3600) {
  await db.query("select set_config('test.uid', $1, false)", [user])
  return (await db.query<{ allowed: boolean }>("select allowed from public.consume_action_rate_limit($1, $2, $3)", [action, seconds, max])).rows[0].allowed
}

describe("Store listing limit in the database", () => {
  it("allows a store 60 listings an hour and blocks the 61st", async () => {
    for (let i = 0; i < 60; i += 1) expect(await consume(store, "listing_create", 60)).toBe(true)
    expect(await consume(store, "listing_create", 60)).toBe(false)
  })
  it("keeps 12 for individuals, who cannot ask for the store limit", async () => {
    for (let i = 0; i < 12; i += 1) expect(await consume(person, "listing_create", 12)).toBe(true)
    expect(await consume(person, "listing_create", 12)).toBe(false)
    await expect(consume(person, "listing_create", 60)).rejects.toThrow("bad_rate_limit_arguments")
    await expect(consume(suspended, "listing_create", 60)).rejects.toThrow("bad_rate_limit_arguments")
  })
  it("leaves the other limits unchanged and rejects invented ones", async () => {
    expect(await consume(person, "listing_delete", 6)).toBe(true)
    expect(await consume(person, "payment_create", 10)).toBe(true)
    await expect(consume(store, "listing_create", 1000)).rejects.toThrow("bad_rate_limit_arguments")
    await expect(consume(store, "payment_create", 60)).rejects.toThrow("bad_rate_limit_arguments")
  })
})

describe("Choosing the limit in the app", () => {
  function client(sellerType: string | null, results: { data: unknown; error: { message: string } | null }[]) {
    const single = vi.fn(async () => results.shift())
    const rpc = vi.fn(() => ({ single }))
    const from = () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: sellerType ? { seller_type: sellerType } : null }) }) }) })
    return { rpc, supabase: { rpc, from } as unknown as SupabaseClient }
  }
  const ok = { data: { allowed: true }, error: null }
  const args = (max: number) => ["consume_action_rate_limit", { p_action: "listing_create", p_window_seconds: 3600, p_max_hits: max }]

  it.each([["store", 60], ["individual", 12], [null, 12]])("uses the right limit for %s", async (type, max) => {
    const { rpc, supabase } = client(type, [ok])
    await enforceListingCreateLimit(supabase, "user")
    expect(rpc.mock.calls).toEqual([args(max)])
  })
  it("falls back to the old limit while the migration is missing", async () => {
    const { rpc, supabase } = client("store", [{ data: null, error: { message: "bad_rate_limit_arguments" } }, ok])
    await enforceListingCreateLimit(supabase, "user")
    expect(rpc.mock.calls).toEqual([args(60), args(12)])
  })
  it("does not retry with another limit when the store limit is used up", async () => {
    const { rpc, supabase } = client("store", [{ data: { allowed: false, retry_after_seconds: 600 }, error: null }])
    await expect(enforceListingCreateLimit(supabase, "user")).rejects.toThrow("ძალიან ბევრი მოთხოვნა იყო")
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})
