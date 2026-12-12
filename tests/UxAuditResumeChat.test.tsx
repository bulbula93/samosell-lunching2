import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import ProfilePhoneRequiredCard from "@/components/dashboard/ProfilePhoneRequiredCard"
import { consumeChatIntent, messageReturnPath, wantsListingChat } from "@/lib/resume-chat"

const update = vi.fn()
const single = vi.fn()
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      update: (values: unknown) => {
        update(values)
        return { eq: () => ({ select: () => ({ single }) }) }
      },
    }),
  }),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock("@/app/dashboard/profile/actions", () => ({ refreshPublicProfileAction: vi.fn().mockResolvedValue({ ok: true }) }))

beforeEach(() => { update.mockReset(); single.mockResolvedValue({ data: { id: "u1" }, error: null }) })

describe("UX audit: guest message intent and required phone", () => {
  it("distinguishes chat from favorites and consumes only the matching listing once", () => {
    expect(wantsListingChat("/listing/a")).toBe(false)
    const path = messageReturnPath("/listing/a?search_id=test")
    expect(wantsListingChat(path)).toBe(true)
    window.history.replaceState({}, "", path)
    expect(consumeChatIntent("b")).toBe(false)
    expect(consumeChatIntent("a")).toBe(true)
    expect(consumeChatIntent("a")).toBe(false)
    expect(window.location.search).toBe("?search_id=test")
  })

  it("allows retry if the update did not affect any profile", async () => {
    single.mockResolvedValueOnce({ data: null, error: null })
    const user = userEvent.setup()
    render(<ProfilePhoneRequiredCard userId="u1" />)
    await user.type(screen.getByLabelText("ტელეფონის ნომერი"), "+995 555 12 34 56")
    await user.click(screen.getByRole("button"))
    expect(await screen.findByText(/ნომერი ვერ შეინახა/)).toBeInTheDocument()
    expect(screen.getByRole("button")).toBeEnabled()
    await user.click(screen.getByRole("button"))
    expect(single).toHaveBeenCalledTimes(2)
  })

  it("rejects an invalid phone and saves a valid one to the profile", async () => {
    const user = userEvent.setup()
    render(<ProfilePhoneRequiredCard userId="u1" />)
    await user.type(screen.getByLabelText("ტელეფონის ნომერი"), "abc")
    await user.click(screen.getByRole("button", { name: "შენახვა და გაგრძელება" }))
    expect(update).not.toHaveBeenCalled()
    expect(screen.getByText(/ჩაწერე მოქმედი ტელეფონის ნომერი/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText("ტელეფონის ნომერი"))
    await user.type(screen.getByLabelText("ტელეფონის ნომერი"), "+995 555 12 34 56")
    await user.click(screen.getByRole("button", { name: "შენახვა და გაგრძელება" }))
    expect(update).toHaveBeenCalledWith({ store_phone: "+995 555 12 34 56" })
  })
})
