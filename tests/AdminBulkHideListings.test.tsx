import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), requireAdmin: vi.fn(), invalidate: vi.fn() }))
vi.mock("@/lib/auth", () => ({ requireAdminUser: mocks.requireAdmin }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/public-marketplace-invalidation", () => ({ invalidatePublicMarketplace: mocks.invalidate }))
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`REDIRECT:${url}`) } }))
import { adminBulkHideListingsAction } from "@/app/admin/actions"
import BulkHideListings from "@/components/admin/BulkHideListings"

const id = (n: number) => `5f0c2a54-3e0b-4d6a-9a41-${String(n).padStart(12, "0")}`
const run = (ids: string[], extra: Record<string, string> = {}) => {
  const f = new FormData()
  ids.forEach((v) => f.append("listingIds", v))
  Object.entries(extra).forEach(([k, v]) => f.set(k, v))
  return adminBulkHideListingsAction(f).catch((e: Error) => decodeURIComponent(e.message.replace(/\+/g, " ")))
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.requireAdmin.mockResolvedValue({ supabase: { rpc: mocks.rpc } })
  mocks.rpc.mockResolvedValue({ error: null })
})

describe("adminBulkHideListingsAction", () => {
  it("hides each selected listing once through the audited RPC and keeps the filters", async () => {
    const res = await run([id(1), id(2), id(1)], { q: "ბოთლ", status: "active" })
    expect(mocks.rpc.mock.calls).toEqual([1, 2].map((n) => ["admin_manage_listing", { p_listing_id: id(n), p_action: "hide", p_note: "" }]))
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
    expect(res).toContain("/admin/listings?q=ბოთლ&status=active&ok=დაიმალა 2 განცხადება.")
  })

  it.each([[[]], [["x"]], [[id(1), "x"]], [Array.from({ length: 101 }, (_, n) => id(n))]])(
    "rejects an invalid selection before touching the database",
    async (ids) => {
      expect(await run(ids)).toContain("error=")
      expect(mocks.requireAdmin).not.toHaveBeenCalled()
      expect(mocks.rpc).not.toHaveBeenCalled()
    },
  )

  it("does nothing when the caller is not an admin", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT:/dashboard"))
    expect(await run([id(1)])).toBe("REDIRECT:/dashboard")
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it("reports a partial failure honestly", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: { message: "listing_not_hideable" } })
    const res = await run([id(1), id(2)])
    expect(res).toContain("error=დაიმალა 1, ვერ დაიმალა 1.")
    expect(mocks.invalidate).toHaveBeenCalledTimes(1)
  })
})

describe("BulkHideListings", () => {
  const view = () => render(
    <BulkHideListings q="" status="all" selectableCount={2}>
      {[1, 2].map((n) => (
        <input key={n} type="checkbox" name="listingIds" value={id(n)} form="admin-bulk-hide" data-vip={n === 2} aria-label={`l${n}`} />
      ))}
    </BulkHideListings>,
  )

  it("counts, selects all, warns about VIP and asks for confirmation before submitting", async () => {
    const user = userEvent.setup()
    view()
    const hide = () => screen.getByRole("button", { name: "მონიშნულების დამალვა" })
    expect(hide()).toBeDisabled()
    await user.click(screen.getByLabelText("l1"))
    expect(screen.getByText("მონიშნულია: 1")).toBeInTheDocument()
    expect(screen.queryByText(/VIP/)).toBeNull()

    await user.click(screen.getByRole("button", { name: /ყველას მონიშვნა/ }))
    expect(screen.getByLabelText("l2")).toBeChecked()
    expect(screen.getByText(/VIP: 1/)).toBeInTheDocument()

    await user.click(hide())
    const submit = screen.getByRole("button", { name: "დიახ, დამალე 2" })
    expect(submit).toHaveAttribute("type", "submit")
    const data = new FormData(submit.closest("form")!)
    expect(data.getAll("listingIds")).toEqual([id(1), id(2)])
    expect(mocks.rpc).not.toHaveBeenCalled()

    // Changing the selection cancels the pending confirmation.
    await user.click(screen.getByLabelText("l2"))
    expect(hide()).toBeEnabled()
  })
})
