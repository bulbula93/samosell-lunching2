// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

const migration = readFileSync("supabase/migrations/20261227090000_block_suspended_seller_listings.sql", "utf8")
const suspended = "11111111-1111-4111-8111-111111111111"
const normal = "22222222-2222-4222-8222-222222222222"
let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated;
    create table public.profiles (id uuid primary key, is_suspended boolean not null default false);
    create table public.listings (id serial primary key, seller_id uuid, status text, title text);
  `)
  await db.exec(migration)
}, 30000)
beforeEach(async () => {
  await db.exec(`
    delete from public.listings; delete from public.profiles;
    insert into public.profiles values ('${suspended}', false), ('${normal}', false);
    insert into public.listings (id, seller_id, status, title) values
      (101, '${suspended}', 'active', 'a'), (102, '${suspended}', 'archived', 'b'), (103, '${normal}', 'archived', 'c');
    update public.profiles set is_suspended = true where id = '${suspended}';
  `)
})
afterAll(async () => { await db?.close() })

const insert = (seller: string, status: string) =>
  db.query("insert into public.listings (seller_id, status, title) values ($1, $2, 'x')", [seller, status])
const setStatus = (id: number, status: string) =>
  db.query("update public.listings set status = $2 where id = $1", [id, status])

describe("A suspended account cannot publish listings", () => {
  it("blocks inserting an active listing", async () => {
    await expect(insert(suspended, "active")).rejects.toThrow("seller_suspended_cannot_publish")
  })
  it("blocks switching an archived listing back to active", async () => {
    await expect(setStatus(102, "active")).rejects.toThrow("seller_suspended_cannot_publish")
    expect((await db.query("select status from public.listings where id = 102")).rows).toEqual([{ status: "archived" }])
  })
  it("blocks moving a listing onto a suspended seller", async () => {
    await expect(db.query("update public.listings set seller_id = $1, status = 'active' where id = 103", [suspended])).rejects.toThrow("seller_suspended_cannot_publish")
  })
  it.each(["draft", "archived", "sold"])("still allows a %s listing and cleanup", async (status) => {
    await expect(insert(suspended, status)).resolves.toBeDefined()
    await expect(setStatus(101, status)).resolves.toBeDefined()
  })
  it("still allows editing a listing that is already active and deleting it", async () => {
    await expect(db.query("update public.listings set title = 'new', status = 'active' where id = 101")).resolves.toBeDefined()
    await expect(db.query("delete from public.listings where id = 101")).resolves.toBeDefined()
  })
  it("does not affect other sellers, and restored accounts can publish again", async () => {
    await expect(insert(normal, "active")).resolves.toBeDefined()
    await expect(setStatus(103, "active")).resolves.toBeDefined()
    await db.query("update public.profiles set is_suspended = false where id = $1", [suspended])
    await expect(setStatus(102, "active")).resolves.toBeDefined()
  })
  it("cannot be called directly by clients", async () => {
    const { rows } = await db.query("select has_function_privilege('authenticated', 'public.prevent_suspended_seller_active_listing()', 'execute') allowed")
    expect(rows).toEqual([{ allowed: false }])
  })
})
