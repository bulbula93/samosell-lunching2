// @vitest-environment node
import { PGlite } from "@electric-sql/pglite"
import { readFileSync } from "node:fs"
import { afterAll, beforeAll, expect, it } from "vitest"

const a = "11111111-1111-4111-8111-111111111111", b = "22222222-2222-4222-8222-222222222222"
let db: PGlite
async function as(uid: string, sql: string, role = "authenticated") {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${uid}',false)`)
  try { return (await db.query(sql)).rows } finally { await db.exec("reset role") }
}
beforeAll(async () => {
  db = new PGlite()
  // As in Production: signed-in users have no USAGE on the private schema.
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create schema auth; create schema private;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to authenticated,anon;
    create table profiles(id uuid primary key); insert into profiles values('${a}'),('${b}');
    create table listings(id int primary key,seller_id uuid); insert into listings values(1,'${a}');
    grant select,insert,update on listings to authenticated;
  `)
  const sql = readFileSync("supabase/migrations/20261217150000_measurements_and_size_preferences.sql", "utf8")
  await db.exec(sql); await db.exec(sql)
}, 30_000)
afterAll(async () => { await db?.close() })

it("accepts known centimetre values and null as a signed-in seller", async () => {
  await as(a, `update listings set measurements='{"chest":52,"length":68.5}'`)
  await as(a, "update listings set measurements=null")
})
it.each(["{}", "[]", '{"chest":0}', '{"chest":301}', '{"chest":"52"}', '{"chest":null}', '{"hack":5}', '"x"'])("rejects %s", async (value) => {
  await expect(as(a, `update listings set measurements='${value}'`)).rejects.toThrow(/listings_measurements_check/)
})
it("keeps sizes private to their owner", async () => {
  await as(a, `insert into user_size_preferences(user_id,sizes) values('${a}',array['clothing:M','shoes:38'])`)
  expect(await as(b, "select * from user_size_preferences")).toEqual([])
  expect(await as(b, `update user_size_preferences set sizes=array['clothing:S'] returning 1`)).toEqual([])
  await expect(as(b, `insert into user_size_preferences(user_id,sizes) values('${a}',array['clothing:M'])`)).rejects.toThrow()
  await expect(as("", "select * from user_size_preferences", "anon")).rejects.toThrow(/permission denied/)
  for (const bad of ["array[]::text[]", "array['x:M']", "array['shoes:<b>']", "array[null]", "array_fill('shoes:38'::text,array[21])"]) {
    await expect(as(a, `update user_size_preferences set sizes=${bad}`)).rejects.toThrow(/check/)
  }
  await expect(as(a, "select private.valid_size_preferences(array['shoes:38'])")).rejects.toThrow(/permission denied/)
})
