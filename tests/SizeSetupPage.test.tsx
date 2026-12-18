import { render, screen } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import DashboardProfilePage from "@/app/dashboard/profile/page"
import { sizeSetupHref } from "@/lib/catalog-my-size"

const db = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), eq: vi.fn(), read: vi.fn() }))
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url) } }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: db.getUser }, from: db.from }) }))
vi.mock("@/components/listings/RecommendedForYouRail", () => ({ clearRecommendationCache: vi.fn() }))
vi.mock("@/components/dashboard/ProfileForm", () => ({ default: () => <div>Profile editor</div> }))

const setup = () => DashboardProfilePage({ searchParams: Promise.resolve({ setup: "sizes", category: "footwear" }) })
beforeEach(() => {
  vi.clearAllMocks()
  db.getUser.mockResolvedValue({ data: { user: { id: "owner" } } })
  db.eq.mockReturnValue({ maybeSingle: db.read })
  db.from.mockImplementation((table: string) => ({
    select: () => table === "sizes" ? { data: [{ group_name: "shoes", label: "42" }] } : { eq: db.eq },
  }))
})

it.each([[], ["clothing:M"]].map(sizes => ({ sizes })))("opens the form immediately with $sizes", async ({ sizes }) => {
  db.read.mockResolvedValue({ data: { sizes } })
  render(await setup())
  expect(document.querySelector("#my-sizes")).toHaveAttribute("open")
  expect(screen.getByRole("button", { name: "42", pressed: false })).toBeEnabled()
  if (sizes.length) expect(screen.getByRole("button", { name: "M", pressed: true })).toBeEnabled()
  expect(screen.getByRole("link", { name: /კატალოგში დაბრუნება/ })).toHaveAttribute("href", "/catalog/footwear")
  expect(db.eq).toHaveBeenCalledWith("user_id", "owner")
  expect(db.from).toHaveBeenCalledTimes(2)
  expect(screen.queryByText("Profile editor")).toBeNull()
})

it("preserves the setup destination for guests without accepting an external category", async () => {
  db.getUser.mockResolvedValue({ data: { user: null } })
  await expect(setup()).rejects.toThrow(sizeSetupHref("footwear", false))
  expect(sizeSetupHref("//outside.invalid", true)).toBe("/dashboard/profile?setup=sizes")
  expect(db.from).not.toHaveBeenCalled()
})

it("offers a retry instead of a writable empty form on a failed read", async () => {
  db.read.mockResolvedValue({ data: null, error: { message: "unavailable" } })
  render(await setup())
  expect(screen.getByRole("alert")).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: "ზომების შენახვა" })).toBeNull()
  expect(screen.getByRole("link", { name: "სცადე ხელახლა" })).toHaveAttribute("href", sizeSetupHref("footwear", true))
})
