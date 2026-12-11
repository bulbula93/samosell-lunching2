import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import LoginToMessageLink from "@/components/listings/LoginToMessageLink"
import ProfilePhoneRequiredCard from "@/components/dashboard/ProfilePhoneRequiredCard"
import { consumeChatIntent } from "@/lib/resume-chat"

const update = vi.fn()
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ from: () => ({ update: (values: unknown) => { update(values); return { eq: async () => ({ error: null }) } } }) }),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock("@/app/dashboard/profile/actions", () => ({ refreshPublicProfileAction: vi.fn().mockResolvedValue({ ok: true }) }))

beforeEach(() => { window.sessionStorage.clear(); update.mockReset() })

describe("UX audit: guest message intent and required phone", () => {
  it("remembers the listing when a guest taps login-to-message and consumes it once", async () => {
    render(<LoginToMessageLink href="/login?next=%2Flisting%2Fa" listingSlug="a">მიწერე</LoginToMessageLink>)
    await userEvent.click(screen.getByRole("link"))
    expect(consumeChatIntent("b")).toBe(false)
    expect(consumeChatIntent("a")).toBe(true)
    expect(consumeChatIntent("a")).toBe(false)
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
