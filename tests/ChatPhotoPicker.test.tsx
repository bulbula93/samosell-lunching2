import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ shrink: vi.fn(), upload: vi.fn(), prepare: vi.fn(), send: vi.fn(), abort: vi.fn() }))
vi.mock("@/lib/listing-image-compression", () => ({ prepareListingImageForUpload: mocks.shrink }))
vi.mock("@/app/admin/support/chats/actions", () => ({
  abortAdminSupportImageAction: mocks.abort, loadOlderAdminSupportMessagesAction: vi.fn(), markAdminSupportChatReadAction: vi.fn(async () => ({ ok: true })),
  prepareAdminSupportImageAction: mocks.prepare, sendAdminSupportImageAction: mocks.send, sendAdminSupportMessageAction: vi.fn(),
}))
vi.mock("@/lib/supabase/client", () => ({ createClient: () => {
  const channel = { on: () => channel, subscribe: () => channel }
  return { channel: () => channel, removeChannel: vi.fn(), storage: { from: () => ({ uploadToSignedUrl: mocks.upload }) } }
} }))
import AdminSupportChatClient from "@/components/admin/AdminSupportChatClient"
import { prepareChatImage } from "@/lib/chat-image-client"

const file = (size: number, type = "image/jpeg", name = "photo.jpg") => { const f = new File(["x"], name, { type }); Object.defineProperty(f, "size", { value: size }); return f }
const MB = 1024 * 1024
beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollTo = vi.fn() as never
  URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = vi.fn()
  mocks.upload.mockResolvedValue({ error: null })
  mocks.prepare.mockResolvedValue({ ok: true, path: "p", token: "t" })
  mocks.send.mockResolvedValue({ ok: true, message: { id: "m", chat_id: "c", sender_id: "a", body: "📷 ფოტო", created_at: "2026-12-20T16:00:00Z", message_type: "image" } })
})
const setup = () => {
  const { container } = render(<AdminSupportChatClient chatId="c" buyerId="b" buyerLastReadAt={null} initialMessages={[]} initialHasMore={false} />)
  return container.querySelector("input[type=file]") as HTMLInputElement
}

describe("chat photo shrinking", () => {
  it("accepts a 12 MB phone photo once it is shrunk, and explains what cannot be used", async () => {
    mocks.shrink.mockResolvedValueOnce(file(2 * MB, "image/webp"))
    expect(await prepareChatImage(file(12 * MB))).toMatchObject({ ok: true, file: { type: "image/webp" } })
    mocks.shrink.mockImplementationOnce(async (f: File) => f)
    expect(await prepareChatImage(file(12 * MB))).toMatchObject({ ok: false })
    expect(await prepareChatImage(file(60 * MB))).toMatchObject({ ok: false })
    expect(await prepareChatImage(file(MB, "image/heic"))).toMatchObject({ ok: false })
  })
})

describe("admin support photo button", () => {
  it("uploads the shrunk photo, not the original, and clears the form", async () => {
    const small = file(MB, "image/webp", "photo.webp")
    mocks.shrink.mockResolvedValue(small)
    const input = setup()
    fireEvent.change(input, { target: { files: [file(12 * MB)] } })
    await screen.findByText("photo.webp")
    fireEvent.click(screen.getByRole("button", { name: "გაგზავნა" }))
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ path: "p", mimeType: "image/webp", size: MB })))
    expect(mocks.upload).toHaveBeenCalledWith("p", "t", small, { contentType: "image/webp" })
    await waitFor(() => expect(screen.queryByText("photo.webp")).toBeNull())
  })
  it("cleans up and keeps the photo selected when the upload fails", async () => {
    mocks.shrink.mockImplementation(async (f: File) => f)
    mocks.upload.mockResolvedValue({ error: new Error("net") })
    fireEvent.change(setup(), { target: { files: [file(MB)] } })
    await screen.findByText("photo.jpg")
    fireEvent.click(screen.getByRole("button", { name: "გაგზავნა" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("ატვირთვა ვერ მოხერხდა")
    expect(mocks.abort).toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
    expect(screen.getByText("photo.jpg")).toBeInTheDocument()
  })
  it("a slow earlier photo cannot replace a newer choice", async () => {
    let finishFirst!: (f: File) => void
    mocks.shrink.mockImplementationOnce(() => new Promise((r) => { finishFirst = r })).mockImplementationOnce(async (f: File) => f)
    const input = setup()
    fireEvent.change(input, { target: { files: [file(MB, "image/jpeg", "first.jpg")] } })
    fireEvent.change(input, { target: { files: [file(MB, "image/jpeg", "second.jpg")] } })
    await screen.findByText("second.jpg")
    finishFirst(file(MB, "image/jpeg", "first.jpg"))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText("first.jpg")).toBeNull()
  })
})
