// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ requireAdminUser: vi.fn(), rpc: vi.fn(), redirect: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }))
vi.mock("@/lib/auth", () => ({ requireAdminUser: mocks.requireAdminUser }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }))
import { openSupportChatForUserAction } from "@/app/admin/support/chats/actions"

const ADMIN = "11111111-1111-4111-8111-111111111111"
const ADMIN_2 = "22222222-2222-4222-8222-222222222222"
const OLD_USER = "33333333-3333-4333-8333-333333333333"
const NEW_USER = "44444444-4444-4444-8444-444444444444"
const EXISTING = "55555555-5555-4555-8555-555555555555"
const DIRECT = "66666666-6666-4666-8666-666666666666"

function form(userId: string) {
  const data = new FormData()
  data.set("userId", userId)
  return data
}

describe("openSupportChatForUserAction", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAdminUser.mockResolvedValue({ user: { id: ADMIN }, supabase: { rpc: mocks.rpc } })
  })

  it("takes the admin to the Help thread it opened", async () => {
    mocks.rpc.mockResolvedValue({ data: EXISTING, error: null })
    await openSupportChatForUserAction({ message: "" }, form(OLD_USER))
    expect(mocks.rpc).toHaveBeenCalledWith("admin_open_support_chat", { p_user_id: OLD_USER })
    expect(mocks.redirect).toHaveBeenCalledWith(`/admin/support/chats/${EXISTING}`)
  })

  it("rejects bad input before calling the database", async () => {
    expect(await openSupportChatForUserAction({ message: "" }, form("not-a-uuid"))).toEqual({ message: "მომხმარებელი ვერ მოიძებნა." })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it("explains refusals and a missing database function without redirecting", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "support_user_invalid" } })
    expect((await openSupportChatForUserAction({ message: "" }, form(OLD_USER))).message).toContain("ვერ მისწერ")
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Could not find the function public.admin_open_support_chat(p_user_id)" } })
    expect((await openSupportChatForUserAction({ message: "" }, form(OLD_USER))).message).toContain("ჯერ ჩართული არ არის")
    expect(mocks.redirect).not.toHaveBeenCalled()
  })
})

describe("admin_open_support_chat (real SQL)", () => {
  let db: PGlite
  const open = async (caller: string, target: string | null, role = "authenticated") => {
    await db.exec(`reset role; select set_config('test.uid','${caller}',false); set role ${role}`)
    try {
      return (await db.query<{ id: string }>("select public.admin_open_support_chat($1) as id", [target])).rows[0].id
    } finally {
      await db.exec("reset role")
    }
  }

  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon; create role authenticated; create schema auth;
      grant usage on schema public, auth to anon, authenticated;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create table profiles(id uuid primary key, is_admin boolean default false, is_suspended boolean default false);
      create table chats(
        id uuid primary key default gen_random_uuid(), listing_id uuid, buyer_id uuid, seller_id uuid, chat_type text,
        buyer_last_read_at timestamptz, seller_last_read_at timestamptz, created_at timestamptz default now(),
        check (buyer_id <> seller_id),
        check ((chat_type = 'listing' and listing_id is not null) or (chat_type in ('direct','support') and listing_id is null))
      );
      create unique index chats_support_buyer_unique_idx on chats (buyer_id) where chat_type = 'support';
      create table messages(id uuid primary key default gen_random_uuid(), chat_id uuid, sender_id uuid, body text);
      create table notifications(id uuid primary key default gen_random_uuid(), user_id uuid);`)
    await db.exec(readFileSync("supabase/migrations/20261222200000_admin_open_support_chat.sql", "utf8"))
  })
  afterAll(async () => { await db?.close() })
  beforeEach(async () => {
    await db.exec(`reset role; delete from chats; delete from profiles;
      insert into profiles(id, is_admin) values ('${ADMIN}', true), ('${ADMIN_2}', true), ('${OLD_USER}', false), ('${NEW_USER}', false);
      insert into chats(id, buyer_id, seller_id, chat_type) values
        ('${EXISTING}', '${NEW_USER}', '${ADMIN}', 'support'),
        ('${DIRECT}', '${OLD_USER}', '${ADMIN}', 'direct');`)
  })

  it("returns an existing Help thread instead of making another", async () => {
    expect(await open(ADMIN, NEW_USER)).toBe(EXISTING)
    expect(await open(ADMIN_2, NEW_USER)).toBe(EXISTING)
    expect((await db.query("select count(*)::int as n from chats where chat_type = 'support'")).rows).toEqual([{ n: 1 }])
  })

  it("creates one empty Help thread for an account that has none, with no message or notification", async () => {
    const first = await open(ADMIN, OLD_USER)
    expect(first).not.toBe(DIRECT)
    expect(await open(ADMIN, OLD_USER)).toBe(first)
    const row = (await db.query<Record<string, unknown>>(`select buyer_id, seller_id, chat_type, listing_id from chats where id = '${first}'`)).rows[0]
    expect(row).toEqual({ buyer_id: OLD_USER, seller_id: ADMIN, chat_type: "support", listing_id: null })
    expect((await db.query("select count(*)::int as n from messages")).rows).toEqual([{ n: 0 }])
    expect((await db.query("select count(*)::int as n from notifications")).rows).toEqual([{ n: 0 }])
  })

  it("refuses ordinary users, visitors and suspended admins", async () => {
    await expect(open(OLD_USER, NEW_USER)).rejects.toThrow("not_authorized")
    await expect(open(ADMIN, OLD_USER, "anon")).rejects.toThrow(/permission denied/)
    await db.exec(`update profiles set is_suspended = true where id = '${ADMIN}'`)
    await expect(open(ADMIN, OLD_USER)).rejects.toThrow("not_authorized")
  })

  it("refuses admins, the caller, unknown and empty targets", async () => {
    await expect(open(ADMIN, ADMIN)).rejects.toThrow("support_user_invalid")
    await expect(open(ADMIN, ADMIN_2)).rejects.toThrow("support_user_invalid")
    await expect(open(ADMIN, "77777777-7777-4777-8777-777777777777")).rejects.toThrow("support_user_invalid")
    await expect(open(ADMIN, null)).rejects.toThrow("support_user_invalid")
  })
})
