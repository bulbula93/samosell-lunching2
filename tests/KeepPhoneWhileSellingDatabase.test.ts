// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

const migration = readFileSync("supabase/migrations/20261221180000_keep_phone_while_selling.sql", "utf8")
const seller = "11111111-1111-4111-8111-111111111111"
const legacy = "22222222-2222-4222-8222-222222222222"
let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table public.profiles (id uuid primary key, bio text, store_phone text);
    create table public.listings (id serial primary key, seller_id uuid, status text);
  `)
  await db.exec(migration)
}, 30000)
beforeEach(async () => {
  await db.exec(`
    delete from public.listings; delete from public.profiles;
    insert into public.profiles values ('${seller}', '', '+995 555 00 00 01'), ('${legacy}', '', null);
    insert into public.listings (seller_id, status) values ('${seller}', 'active'), ('${legacy}', 'active');
  `)
})
afterAll(async () => { await db?.close() })

const save = (id: string, phone: string | null) => db.query("update public.profiles set bio = 'new', store_phone = $2 where id = $1", [id, phone])

describe("Keep the phone while a listing is active", () => {
  it.each([null, "", "  "])("blocks removing the phone (%j) and keeps the old value", async (phone) => {
    await expect(save(seller, phone)).rejects.toThrow("seller_phone_required_for_active_listings")
    expect((await db.query("select bio, store_phone from public.profiles where id = $1", [seller])).rows).toEqual([{ bio: "", store_phone: "+995 555 00 00 01" }])
  })
  it("allows changing the phone and saving the profile without a change", async () => {
    await save(seller, "+995 555 00 00 02")
    await save(seller, "+995 555 00 00 02")
    expect((await db.query("select store_phone from public.profiles where id = $1", [seller])).rows).toEqual([{ store_phone: "+995 555 00 00 02" }])
  })
  it.each(["archived", "sold", "draft", "reserved"])("allows removal when the only listing is %s", async (status) => {
    await db.query("update public.listings set status = $2 where seller_id = $1", [seller, status])
    await expect(save(seller, null)).resolves.toBeDefined()
  })
  it("does not lock out older sellers who never had a phone", async () => {
    await expect(save(legacy, null)).resolves.toBeDefined()
  })
  it("cannot be called directly by clients", async () => {
    const { rows } = await db.query("select has_function_privilege('authenticated', 'public.protect_active_listing_seller_phone()', 'execute') allowed")
    expect(rows).toEqual([{ allowed: false }])
  })
})
