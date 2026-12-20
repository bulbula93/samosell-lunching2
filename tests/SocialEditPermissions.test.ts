// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ requireAdminUser: vi.fn(), createSocialStore: vi.fn() }))
vi.mock("@/lib/auth", () => ({ requireAdminUser: mocks.requireAdminUser }))
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`) } }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/social/supabase-store", () => ({ createSocialStore: mocks.createSocialStore }))
import { cancelPostAction, replaceListingsAction, saveCaptionAction } from "@/app/admin/social/edit/[postId]/actions"

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1"
const form = (entries: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(entries)) f.set(k, v); return f }
beforeEach(() => { vi.clearAllMocks() })

describe("planned post editing is admin-only and fails closed", () => {
  for (const [name, action] of Object.entries({ replaceListingsAction, saveCaptionAction, cancelPostAction })) {
    it(name, async () => {
      mocks.requireAdminUser.mockRejectedValueOnce(new Error("REDIRECT:/dashboard"))
      await expect(action(form({ postId: ID, version: "1" }))).rejects.toThrow("REDIRECT:/dashboard")
      expect(mocks.createSocialStore).not.toHaveBeenCalled()
      mocks.requireAdminUser.mockResolvedValue({ user: { id: ID } })
      await expect(action(form({ postId: "../x", version: "1" }))).rejects.toThrow("REDIRECT:/admin/social?error=invalid_input")
      mocks.createSocialStore.mockReturnValue(null)
      await expect(action(form({ postId: ID, version: "1" }))).rejects.toThrow(/REDIRECT:\/admin\/social\?error=/)
    })
  }
})
