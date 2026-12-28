import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ signUp: vi.fn(), limit: vi.fn(), ilike: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signUp: mocks.signUp }, from: () => ({ select: () => ({ ilike: (column: string, pattern: string) => { mocks.ilike(column, pattern); return { limit: mocks.limit } } }) }) }) }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
import RegisterForm from "@/components/auth/RegisterForm"

async function submit() {
  const user = userEvent.setup()
  render(<RegisterForm />)
  await user.type(screen.getByLabelText("მომხმარებლის სახელი"), "nino")
  await user.type(screen.getByPlaceholderText("you@example.com"), "seller@example.com")
  await user.type(screen.getByPlaceholderText("მინიმუმ 6 სიმბოლო"), "password123")
  await user.type(screen.getByPlaceholderText("ჩაწერე იგივე პაროლი"), "password123")
  await user.click(screen.getByRole("button", { name: "რეგისტრაცია" }))
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.signUp.mockResolvedValue({ data: { session: null }, error: null })
  mocks.limit.mockResolvedValue({ data: [], error: null })
})

describe("Registration with a taken username", () => {
  it("explains the problem before signup and lets the visitor try again", async () => {
    mocks.limit.mockResolvedValue({ data: [{ id: "x" }], error: null })
    await submit()
    expect(screen.getByText(/ეს მომხმარებლის სახელი დაკავებულია/)).toBeInTheDocument()
    expect(mocks.signUp).not.toHaveBeenCalled()
    expect(mocks.ilike).toHaveBeenCalledWith("username", "nino")
    expect(screen.getByRole("button", { name: "რეგისტრაცია" })).toBeEnabled()
  })
  it("translates the database error when the name is taken during signup", async () => {
    mocks.signUp.mockResolvedValue({ data: {}, error: { status: 500, message: "Database error saving new user" } })
    await submit()
    expect(screen.getByText(/ეს მომხმარებლის სახელი დაკავებულია/)).toBeInTheDocument()
    expect(screen.queryByText(/Database error/)).not.toBeInTheDocument()
  })
  it("still registers when the lookup fails", async () => {
    mocks.limit.mockRejectedValue(new Error("offline"))
    await submit()
    expect(mocks.signUp).toHaveBeenCalledTimes(1)
  })
})
