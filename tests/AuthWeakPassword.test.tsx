import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ signUp: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(), limit: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { signUp: mocks.signUp, updateUser: mocks.updateUser, signOut: mocks.signOut },
    from: () => ({ select: () => ({ eq: () => ({ limit: mocks.limit }) }) }),
  }),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
import RegisterForm from "@/components/auth/RegisterForm"
import ResetPasswordForm from "@/components/auth/ResetPasswordForm"
import { isWeakPasswordError } from "@/lib/auth-errors"

// The exact error Supabase Auth returned in production for a common password.
const weakPasswordError = {
  name: "AuthWeakPasswordError",
  code: "weak_password",
  status: 422,
  message: "Password is known to be weak and easy to guess, please choose a different one.",
  reasons: ["pwned"],
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.limit.mockResolvedValue({ data: [], error: null })
})

describe("isWeakPasswordError", () => {
  it("recognises Supabase's weak password error by code, name or message", () => {
    expect(isWeakPasswordError(weakPasswordError)).toBe(true)
    expect(isWeakPasswordError({ code: "weak_password" })).toBe(true)
    expect(isWeakPasswordError({ message: weakPasswordError.message })).toBe(true)
  })
  it("leaves other errors alone", () => {
    expect(isWeakPasswordError(null)).toBe(false)
    expect(isWeakPasswordError({ message: "User already registered" })).toBe(false)
    expect(isWeakPasswordError({ code: "over_email_send_rate_limit", message: "rate limit" })).toBe(false)
  })
})

describe("Registration with a weak password", () => {
  it("explains the problem in Georgian instead of showing the English message", async () => {
    mocks.signUp.mockResolvedValue({ data: {}, error: weakPasswordError })
    const user = userEvent.setup()
    render(<RegisterForm />)
    await user.type(screen.getByPlaceholderText("you@example.com"), "seller@example.com")
    await user.type(screen.getByPlaceholderText("მინიმუმ 6 სიმბოლო"), "123456")
    await user.type(screen.getByPlaceholderText("ჩაწერე იგივე პაროლი"), "123456")
    await user.click(screen.getByRole("button", { name: "რეგისტრაცია" }))

    expect(screen.getByText(/ეს პაროლი ძალიან მარტივია/)).toBeInTheDocument()
    expect(screen.queryByText(/known to be weak/)).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "რეგისტრაცია" })).toBeEnabled()
  })
})

describe("Password reset with a weak password", () => {
  it("says the password is too simple instead of blaming an expired link", async () => {
    mocks.updateUser.mockResolvedValue({ data: {}, error: weakPasswordError })
    const user = userEvent.setup()
    render(<ResetPasswordForm />)
    await user.type(screen.getByPlaceholderText("მინიმუმ 6 სიმბოლო"), "123456")
    await user.type(screen.getByPlaceholderText("გაიმეორე პაროლი"), "123456")
    await user.click(screen.getByRole("button", { name: "ახალი პაროლის შენახვა" }))

    expect(screen.getByText(/ეს პაროლი ძალიან მარტივია/)).toBeInTheDocument()
    expect(screen.queryByText(/ვადაგასული/)).not.toBeInTheDocument()
    expect(mocks.signOut).not.toHaveBeenCalled()
  })
})
