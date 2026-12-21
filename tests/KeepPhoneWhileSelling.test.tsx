import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { EMPTY_EDITABLE_PROFILE } from "@/lib/profile-editor"

const db = vi.hoisted(() => ({ from: vi.fn(), count: vi.fn(), update: vi.fn(), single: vi.fn(), refresh: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: db.refresh }) }))
vi.mock("@/app/dashboard/profile/actions", () => ({ refreshPublicProfileAction: vi.fn(async () => ({ ok: true })) }))
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: db.from, storage: { from: vi.fn() } }) }))
import ProfileForm from "@/components/dashboard/ProfileForm"

const withPhone = { ...EMPTY_EDITABLE_PROFILE, username: "nino", full_name: "ნინო", seller_type: "individual", store_phone: "+995 555 12 34 56" }

beforeEach(() => {
  vi.resetAllMocks()
  db.count.mockResolvedValue({ count: 0, error: null })
  db.single.mockResolvedValue({ data: { id: "owner" }, error: null })
  db.update.mockReturnValue({ eq: () => ({ select: () => ({ single: db.single }) }) })
  db.from.mockImplementation((table: string) => table === "listings"
    ? { select: () => ({ eq: () => ({ eq: db.count }) }) }
    : { update: db.update })
})

async function clearPhoneAndSave() {
  const user = userEvent.setup()
  await user.clear(screen.getByLabelText("ტელეფონი"))
  await user.click(screen.getByRole("button", { name: "ცვლილებების შენახვა" }))
}

describe("Removing the phone in the profile form", () => {
  it("explains what to do first while a listing is active, and saves nothing", async () => {
    db.count.mockResolvedValue({ count: 2, error: null })
    render(<ProfileForm userId="owner" initialProfile={withPhone} />)
    await clearPhoneAndSave()
    expect(await screen.findByText(/ჯერ განცხადება დაარქივე ან გაყიდულად მონიშნე/)).toBeVisible()
    expect(db.count).toHaveBeenCalledWith("status", "active")
    expect(db.update).not.toHaveBeenCalled()
  })
  it("removes the phone when nothing is active", async () => {
    render(<ProfileForm userId="owner" initialProfile={withPhone} />)
    await clearPhoneAndSave()
    await vi.waitFor(() => expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ store_phone: null })))
  })
  it("shows the same explanation when the database refuses", async () => {
    db.single.mockResolvedValue({ data: null, error: { message: "seller_phone_required_for_active_listings" } })
    render(<ProfileForm userId="owner" initialProfile={withPhone} />)
    await clearPhoneAndSave()
    expect(await screen.findByText(/ჯერ განცხადება დაარქივე ან გაყიდულად მონიშნე/)).toBeVisible()
  })
  it("does not check listings for a seller who never had a phone", async () => {
    render(<ProfileForm userId="owner" initialProfile={{ ...withPhone, store_phone: "" }} />)
    await userEvent.click(screen.getByRole("button", { name: "ცვლილებების შენახვა" }))
    await vi.waitFor(() => expect(db.update).toHaveBeenCalled())
    expect(db.count).not.toHaveBeenCalled()
  })
})
