// @vitest-environment node
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ requireAdminUser: vi.fn(), rpc: vi.fn(), chat: vi.fn(), download: vi.fn(), remove: vi.fn(), used: vi.fn(), notify: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/auth", () => ({ requireAdminUser: mocks.requireAdminUser }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({
  storage: { from: () => ({ download: mocks.download, remove: mocks.remove, createSignedUploadUrl: async () => ({ data: { token: "t" }, error: null }) }) },
  from: (table: string) => table === "notifications" ? { insert: mocks.notify } : { select: () => ({ eq: () => ({ limit: mocks.used }) }) },
}) }))
import { abortAdminSupportImageAction, prepareAdminSupportImageAction, sendAdminSupportImageAction } from "@/app/admin/support/chats/actions"

const ADMIN = "11111111-1111-4111-8111-111111111111"
const ADMIN_2 = "22222222-2222-4222-8222-222222222222"
const BUYER = "33333333-3333-4333-8333-333333333333"
const SUPPORT = "44444444-4444-4444-8444-444444444444"
const PRIVATE = "55555555-5555-4555-8555-555555555555"
const FILE = "66666666-6666-4666-8666-666666666666"
const REQ = "77777777-7777-4777-8777-777777777777"
const path = `${ADMIN}/${SUPPORT}/${FILE}.jpg`
const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])])

describe("admin photo reply actions", () => {
  const input = { chatId: SUPPORT, body: "", path, mimeType: "image/jpeg", size: 4, clientRequestId: REQ }
  beforeEach(() => {
    vi.clearAllMocks()
    const chain = { select: () => chain, eq: () => chain, maybeSingle: mocks.chat }
    mocks.rpc.mockImplementation((name: string) => name === "admin_send_support_image"
      ? { single: async () => ({ data: { message_id: "m1", message_body: "📷 ფოტო", message_created_at: "2026-12-20T16:00:00Z", recipient_id: BUYER }, error: null }) }
      : Promise.resolve({ error: null }))
    mocks.requireAdminUser.mockResolvedValue({ user: { id: ADMIN }, supabase: { rpc: mocks.rpc, from: () => chain } })
    mocks.chat.mockResolvedValue({ data: { id: SUPPORT }, error: null })
    mocks.download.mockResolvedValue({ data: jpeg, error: null })
    mocks.remove.mockResolvedValue({ error: null })
    mocks.used.mockResolvedValue({ data: [], error: null })
    mocks.notify.mockResolvedValue({ error: null })
  })
  it("sends a photo and notifies the customer", async () => {
    expect(await sendAdminSupportImageAction(input)).toMatchObject({ ok: true, message: { id: "m1", message_type: "image", sender_id: ADMIN } })
    expect(mocks.notify).toHaveBeenCalledWith(expect.objectContaining({ user_id: BUYER, href: `/dashboard/chats/${SUPPORT}` }))
    expect(mocks.remove).not.toHaveBeenCalled()
  })
  it("rejects a file that is not the claimed image and deletes it", async () => {
    mocks.download.mockResolvedValue({ data: new Blob(["<svg"]), error: null })
    expect(await sendAdminSupportImageAction(input)).toMatchObject({ ok: false })
    expect(mocks.remove).toHaveBeenCalledWith([path])
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
  it("rejects another person's path and never deletes a photo that a message uses", async () => {
    expect(await sendAdminSupportImageAction({ ...input, path: path.replace(ADMIN, ADMIN_2) })).toMatchObject({ ok: false })
    expect(await abortAdminSupportImageAction({ chatId: SUPPORT, path: path.replace(ADMIN, ADMIN_2) })).toEqual({ ok: false })
    mocks.used.mockResolvedValue({ data: [{ id: "m1" }], error: null })
    expect(await abortAdminSupportImageAction({ chatId: SUPPORT, path })).toEqual({ ok: false })
    expect(mocks.remove).not.toHaveBeenCalled()
  })
  it("gives an upload link only for support chats", async () => {
    expect(await prepareAdminSupportImageAction({ chatId: SUPPORT, mimeType: "image/jpeg", size: 4 })).toMatchObject({ ok: true, token: "t" })
    mocks.chat.mockResolvedValue({ data: null, error: null })
    expect(await prepareAdminSupportImageAction({ chatId: PRIVATE, mimeType: "image/jpeg", size: 4 })).toMatchObject({ ok: false })
    expect(await prepareAdminSupportImageAction({ chatId: SUPPORT, mimeType: "image/svg+xml", size: 4 })).toMatchObject({ ok: false })
  })
})

describe("admin_send_support_image (real SQL)", () => {
  let db: PGlite
  const send = async (user: string, over: Partial<Record<"chat" | "path" | "mime" | "size" | "req", string | number>> = {}, role = "authenticated") => {
    await db.exec(`reset role; select set_config('test.uid','${user}',false); set role ${role}`)
    const chat = String(over.chat ?? SUPPORT)
    try {
      return (await db.query<Record<string, string>>("select * from public.admin_send_support_image($1,$2,$3,$4,$5,$6)",
        [chat, " ", over.path ?? `${user}/${chat}/${FILE}.jpg`, over.mime ?? "image/jpeg", over.size ?? 4, over.req ?? REQ])).rows[0]
    } finally { await db.exec("reset role") }
  }
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema storage;
      grant usage on schema public, auth to anon, authenticated;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create table profiles(id uuid primary key, is_admin boolean, is_suspended boolean default false);
      create table chats(id uuid primary key, buyer_id uuid, seller_id uuid, chat_type text, seller_last_read_at timestamptz, seller_archived_at timestamptz);
      create table messages(id uuid primary key default gen_random_uuid(), chat_id uuid, sender_id uuid, body text, created_at timestamptz default now(), client_request_id uuid, message_type text, story_id uuid, media_path text, media_mime_type text, media_size bigint);
      create unique index on messages(sender_id, client_request_id);
      create table storage.objects(bucket_id text, name text);
      create function public.consume_action_rate_limit(a text, b integer, c integer) returns table(allowed boolean, retry_after_seconds integer) language sql as $$ select true, 0 $$;
      insert into profiles values ('${ADMIN}',true),('${ADMIN_2}',true),('${BUYER}',false);
      insert into chats(id,buyer_id,seller_id,chat_type) values ('${SUPPORT}','${BUYER}','${ADMIN}','support'),('${PRIVATE}','${BUYER}','${ADMIN_2}','direct');`)
    await db.exec(readFileSync("supabase/migrations/20261220200000_admin_support_images.sql", "utf8"))
  })
  afterAll(async () => { await db?.close() })
  beforeEach(async () => {
    await db.exec(`reset role; delete from messages; delete from storage.objects; update profiles set is_suspended=false;
      insert into storage.objects select 'chat-images', u||'/'||c||'/${FILE}.jpg' from (values ('${ADMIN}'),('${ADMIN_2}'),('${BUYER}')) a(u), (values ('${SUPPORT}'),('${PRIVATE}')) b(c)`)
  })
  it("works for every active admin and repeats safely", async () => {
    const first = await send(ADMIN)
    expect(first).toMatchObject({ message_body: "📷 ფოტო", recipient_id: BUYER })
    expect((await send(ADMIN)).message_id).toBe(first.message_id)
    await send(ADMIN_2)
    expect((await db.query("select message_type from messages")).rows).toEqual([{ message_type: "image" }, { message_type: "image" }])
  })
  it("refuses customers, visitors, suspended admins and private chats", async () => {
    await expect(send(BUYER)).rejects.toThrow("not_authorized")
    await expect(send(ADMIN, {}, "anon")).rejects.toThrow(/permission denied/)
    await expect(send(ADMIN_2, { chat: PRIVATE })).rejects.toThrow("conversation_not_found")
    await db.exec(`update profiles set is_suspended=true where id='${ADMIN}'`)
    await expect(send(ADMIN)).rejects.toThrow("not_authorized")
  })
  it("refuses wrong paths, types, sizes and missing files", async () => {
    await expect(send(ADMIN, { path: `${ADMIN_2}/${SUPPORT}/${FILE}.jpg` })).rejects.toThrow("chat_image_invalid_path")
    await expect(send(ADMIN, { mime: "image/png" })).rejects.toThrow("chat_image_invalid_path")
    await expect(send(ADMIN, { mime: "image/svg+xml" })).rejects.toThrow("chat_image_invalid_type")
    await expect(send(ADMIN, { size: 8388609 })).rejects.toThrow("chat_image_invalid_size")
    await db.exec("delete from storage.objects")
    await expect(send(ADMIN)).rejects.toThrow("chat_image_missing")
  })
})
