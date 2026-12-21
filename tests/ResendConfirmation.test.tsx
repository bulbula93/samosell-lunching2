import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const auth = vi.hoisted(() => ({ signUp: vi.fn(), signIn: vi.fn(), resend: vi.fn(), limit: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({
  auth: { signUp: auth.signUp, signInWithPassword: auth.signIn, resend: auth.resend },
  from: () => ({ select: () => ({ eq: () => ({ limit: auth.limit }) }) }),
}) }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
import LoginForm from "@/components/auth/LoginForm"
import RegisterForm from "@/components/auth/RegisterForm"

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  auth.limit.mockResolvedValue({ data: [], error: null })
  auth.signUp.mockResolvedValue({ data: { session: null, user: { identities: [{}] } }, error: null })
  auth.resend.mockResolvedValue({ error: null })
})
afterEach(() => { vi.useRealTimers() })

const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } })
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })
async function wait(seconds: number) {
  for (let i = 0; i < seconds; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
}

async function register() {
  render(<RegisterForm nextPath="/dashboard/listings/new" />)
  type(screen.getByLabelText("მომხმარებლის სახელი"), "nino")
  type(screen.getByLabelText("ელფოსტა"), "nino@example.com")
  type(screen.getByLabelText("პაროლი"), "password123")
  type(screen.getByLabelText("გაიმეორე პაროლი"), "password123")
  fireEvent.click(screen.getByRole("button", { name: "რეგისტრაცია" }))
  await flush()
}

describe("Confirmation email after registration", () => {
  it("shows the address, waits a minute, then resends with the same destination", async () => {
    await register()
    expect(screen.getByText("nino@example.com")).toBeVisible()
    expect(screen.queryByRole("button", { name: "რეგისტრაცია" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /თავიდან გაგზავნა 60 წამში/ })).toBeDisabled()
    await wait(60)
    fireEvent.click(screen.getByRole("button", { name: "გაგზავნე თავიდან" }))
    await flush()
    expect(auth.resend).toHaveBeenCalledWith({ type: "signup", email: "nino@example.com", options: { emailRedirectTo: expect.stringContaining("/auth/callback?next=%2Fdashboard%2Flistings%2Fnew&flow=email_signup") } })
    expect(screen.getByText(/მოთხოვნა გაიგზავნა/)).toBeVisible()
    expect(screen.getByRole("button", { name: /60 წამში/ })).toBeDisabled()
  })
  it("lets the visitor correct the address without hitting their own username", async () => {
    await register()
    fireEvent.click(screen.getByRole("button", { name: /მისამართი შეცდომითაა/ }))
    expect(screen.getByLabelText("ელფოსტა")).toHaveValue("nino@example.com")
    expect(screen.getByLabelText("მომხმარებლის სახელი")).toHaveValue("")
  })
  it.each([
    [{ status: 429, message: "rate limit" }, /ცოტა ხნის წინ გაიგზავნა/],
    [{ status: 500, message: "secret detail" }, /ვერ გაიგზავნა/],
  ])("explains a failed resend %j", async (error, text) => {
    auth.resend.mockResolvedValue({ error })
    await register(); await wait(60)
    fireEvent.click(screen.getByRole("button", { name: "გაგზავნე თავიდან" }))
    await flush()
    expect(screen.getByText(text)).toBeVisible()
    expect(screen.queryByText(/secret detail/)).not.toBeInTheDocument()
  })
})

describe("Confirmation email from the login page", () => {
  async function login(code: string) {
    auth.signIn.mockResolvedValue({ error: { code } })
    render(<LoginForm nextPath="/dashboard" />)
    type(document.getElementById("login-email")!, "nino@example.com")
    type(document.getElementById("login-password")!, "password123")
    fireEvent.click(screen.getByRole("button", { name: /^შედი/ }))
    await flush()
  }
  it("offers a new email right away when the address is not confirmed", async () => {
    await login("email_not_confirmed")
    fireEvent.click(screen.getByRole("button", { name: "გაგზავნე თავიდან" }))
    await flush()
    expect(auth.resend).toHaveBeenCalledWith(expect.objectContaining({ type: "signup", email: "nino@example.com" }))
  })
  it("does not offer it for a wrong password", async () => {
    await login("invalid_credentials")
    expect(screen.queryByRole("button", { name: "გაგზავნე თავიდან" })).not.toBeInTheDocument()
  })
})
