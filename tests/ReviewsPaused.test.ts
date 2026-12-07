import { readFileSync } from "node:fs"
import { join } from "node:path"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { REVIEWS_ENABLED } from "@/lib/review-feature"

const mocks = vi.hoisted(() => ({ requireAuthenticatedUser: vi.fn(), redirect: vi.fn() }))
vi.mock("@/lib/auth", () => ({ requireAuthenticatedUser: mocks.requireAuthenticatedUser }))
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))

const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), "utf8")

describe("seller reviews are paused but kept", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.redirect.mockImplementation((path: string) => { throw new Error(`REDIRECT:${path}`) })
  })

  it("the switch is off", () => {
    expect(REVIEWS_ENABLED).toBe(false)
  })

  it("the server action refuses a review before auth or any database access", async () => {
    const { upsertListingReviewAction } = await import("@/app/reviews/actions")
    const form = new FormData()
    form.set("listingId", "277f3329-6c04-4c40-8f33-873ab3ee4f76")
    form.set("listingSlug", "linen-jacket")
    form.set("score", "5")
    form.set("comment", "კარგი გამყიდველი")
    await expect(upsertListingReviewAction(form)).rejects.toThrow("REDIRECT:/listing/linen-jacket?review=error")
    expect(mocks.requireAuthenticatedUser).not.toHaveBeenCalled()
  })

  it("pages hide review UI and skip review queries behind the switch", () => {
    expect(read("app", "listing", "[slug]", "page.tsx")).toContain("{REVIEWS_ENABLED ? <ListingReviewsSection")
    expect(read("app", "seller", "[username]", "page.tsx")).toContain("{REVIEWS_ENABLED ? <SellerReviewsSection")
    expect(read("app", "dashboard", "chats", "[chatId]", "page.tsx")).toContain("const mayReview = REVIEWS_ENABLED")
    expect(read("lib", "listing-page.ts")).toContain("REVIEWS_ENABLED && listing.seller_id")
    expect(read("lib", "public-seller-data.ts")).toContain("REVIEWS_ENABLED\n      ? fetchSellerReviewData")
  })

  it("review code is kept for later", () => {
    for (const file of ["ListingReviewsSection.tsx", "SellerReviewsSection.tsx", "ReviewForm.tsx", "ReviewSummary.tsx"]) {
      expect(read("components", "reviews", file).length).toBeGreaterThan(0)
    }
    expect(read("lib", "reviews.ts")).toContain("fetchSellerReviewData")
  })
})
