// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { isUsernameTakenError, usernameCaseInsensitivePattern } from "@/lib/username-availability"

const migration = readFileSync("supabase/migrations/20261228090000_username_case_insensitive_new_names.sql", "utf8")
const melo = "11111111-1111-4111-8111-111111111111"
const twinA = "22222222-2222-4222-8222-222222222222"
const twinB = "33333333-3333-4333-8333-333333333333"
const newcomer = "44444444-4444-4444-8444-444444444444"
let db: PGlite

async function errorOf(sql: string) {
  try {
    await db.exec(sql)
    return null
  } catch (error) {
    return error as { code?: string; message?: string }
  }
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create table public.profiles (
      id uuid primary key,
      username text unique,
      full_name text
    );
    -- Twins that already exist in production before the migration.
    insert into public.profiles (id, username, full_name) values
      ('${melo}', 'melo', ''),
      ('${twinA}', 'Twin', ''),
      ('${twinB}', 'twin', '');
  `)
  await db.exec(migration)
}, 30000)

afterAll(async () => {
  await db?.close()
})

describe("username case-insensitive uniqueness for new names", () => {
  it("refuses a new profile whose username differs only by case", async () => {
    const error = await errorOf(`insert into public.profiles (id, username) values ('${newcomer}', 'MELO')`)
    expect(error?.code).toBe("23505")
    expect(isUsernameTakenError(error?.message)).toBe(true)
  })

  it("refuses surrounding spaces as a way around the rule", async () => {
    const error = await errorOf(`insert into public.profiles (id, username) values ('${newcomer}', ' Melo ')`)
    expect(error?.code).toBe("23505")
  })

  it("accepts a new, different username and a profile without one", async () => {
    await db.exec(`insert into public.profiles (id, username) values ('${newcomer}', 'melo_shop')`)
    await db.exec(`insert into public.profiles (id, username) values ('55555555-5555-4555-8555-555555555555', null)`)
    const { rows } = await db.query<{ n: number }>("select count(*)::int n from public.profiles")
    expect(rows[0].n).toBe(5)
  })

  it("refuses renaming to another user's name in different case", async () => {
    const error = await errorOf(`update public.profiles set username = 'Melo' where id = '${newcomer}'`)
    expect(error?.code).toBe("23505")
  })

  it("lets existing twins keep saving their profile and change their own case", async () => {
    await db.exec(`update public.profiles set username = 'Twin', full_name = 'saved' where id = '${twinA}'`)
    await db.exec(`update public.profiles set username = 'TWIN' where id = '${twinA}'`)
    await db.exec(`update public.profiles set username = 'Melo' where id = '${melo}'`)
    const { rows } = await db.query<{ username: string }>(`select username from public.profiles where id in ('${twinA}', '${melo}') order by username`)
    expect(rows.map((row) => row.username)).toEqual(["Melo", "TWIN"])
  })

  it("does not change any existing username", async () => {
    const { rows } = await db.query<{ username: string }>(`select username from public.profiles where id = '${twinB}'`)
    expect(rows[0].username).toBe("twin")
  })

  it("is not callable by site roles", async () => {
    const { rows } = await db.query<{ anon: boolean; auth: boolean }>(`
      select has_function_privilege('anon', 'public.enforce_username_case_insensitive_unique()', 'execute') anon,
             has_function_privilege('authenticated', 'public.enforce_username_case_insensitive_unique()', 'execute') auth`)
    expect(rows[0]).toEqual({ anon: false, auth: false })
  })
})

describe("usernameCaseInsensitivePattern", () => {
  it("escapes LIKE wildcards so user_1 does not match userX1", () => {
    expect(usernameCaseInsensitivePattern(" user_1 ")).toBe("user\\_1")
    expect(usernameCaseInsensitivePattern("50%off")).toBe("50\\%off")
    expect(usernameCaseInsensitivePattern("a\\b")).toBe("a\\\\b")
    expect(usernameCaseInsensitivePattern("Melo")).toBe("Melo")
  })

  it("recognises both username uniqueness errors and nothing else", () => {
    expect(isUsernameTakenError('duplicate key value violates unique constraint "profiles_username_key"')).toBe(true)
    expect(isUsernameTakenError("seller_phone_required_for_active_listings")).toBe(false)
    expect(isUsernameTakenError(null)).toBe(false)
  })
})
