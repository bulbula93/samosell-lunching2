// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const migration = readFileSync("supabase/migrations/20261221130000_signup_username_collision.sql", "utf8")
let db: PGlite

async function signUp(id: string, meta: Record<string, string>) {
  await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2)", [id, JSON.stringify(meta)])
  const { rows } = await db.query<{ username: string; full_name: string }>("select username, full_name from public.profiles where id = $1", [id])
  return rows
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, username text unique, full_name text);
  `)
  await db.exec(migration)
  await db.exec("create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();")
}, 30000)

afterAll(async () => { await db?.close() })

describe("Signup username collision migration", () => {
  it("keeps a free username unchanged", async () => {
    expect(await signUp("11111111-1111-4111-8111-111111111111", { username: "nino", full_name: "Nino" })).toEqual([{ username: "nino", full_name: "Nino" }])
  })
  it("creates the account with a suffix when the username is taken, and leaves the owner's name alone", async () => {
    const rows = await signUp("22222222-2222-4222-8222-222222222222", { username: "nino" })
    expect(rows).toHaveLength(1)
    expect(rows[0].username).toMatch(/^nino_[0-9a-f]{4}$/)
    const owner = await db.query("select username from public.profiles where id = '11111111-1111-4111-8111-111111111111'")
    expect(owner.rows).toEqual([{ username: "nino" }])
  })
  it("generates a name when none or only spaces were entered, even if the generated one is taken", async () => {
    expect((await signUp("33333333-3333-4333-8333-333333333333", { username: "  " }))[0].username).toBe("user_33333333")
    expect((await signUp("33333333-4444-4333-8333-333333333333", {}))[0].username).toMatch(/^user_33333333_[0-9a-f]{4}$/)
  })
  it("cannot be executed directly by visitors", async () => {
    const { rows } = await db.query("select has_function_privilege('anon', 'public.handle_new_user()', 'execute') a, has_function_privilege('authenticated', 'public.handle_new_user()', 'execute') b")
    expect(rows).toEqual([{ a: false, b: false }])
  })
})
