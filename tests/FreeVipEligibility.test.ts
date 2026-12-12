import { expect, it, vi } from "vitest"
import { isFirstFreeVipAvailableFor } from "@/lib/free-vip-eligibility"

it.each([
  { count: 0, error: null, expected: true },
  { count: 1, error: null, expected: false },
  { count: null, error: null, expected: false },
  { count: null, error: {message: "unavailable"}, expected: false },
])("offers VIP only for a verified zero count ($count, $error)", async ({count, error, expected}) => {
  vi.stubEnv("FIRST_FREE_VIP_ENABLED", "true")
  try {
    const query = { from() { return this }, select() { return this }, eq() { return this }, count, error }
    const client = query as unknown as Parameters<typeof isFirstFreeVipAvailableFor>[0]
    expect(await isFirstFreeVipAvailableFor(client, "seller")).toBe(expected)
  } finally {
    vi.unstubAllEnvs()
  }
})
