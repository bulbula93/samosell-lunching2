import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const auth = vi.hoisted(() => ({ signUp: vi.fn(), signIn: vi.fn(), resend: vi.fn(), limit: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({
  auth: { signUp: auth.signUp, signInWithPassword: auth.signIn, resend: auth.resend },
  from: () => ({ select: () => ({ eq: () => ({ limit: auth.limit }) }) }),
}) }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
import LoginForm from "@/components/auth/LoginForm"
import RegisterForm from "@/components/auth/RegisterForm"
import { suggestEmailFix } from "@/lib/email-typo"

beforeEach(() => {
  vi.resetAllMocks()
  auth.limit.mockResolvedValue({ data: [], error: null })
  auth.signUp.mockResolvedValue({ data: { session: null, user: { identities: [{}] } }, error: null })
  auth.resend.mockResolvedValue({ error: null })
})

const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } })
const flush = () => act(async () => { await Promise.resolve() })

describe("suggestEmailFix", () => {
  it.each([
    ["nino@gmai.com", "nino@gmail.com"],
    ["nino@gamil.com", "nino@gmail.com"],
    ["nino@gmail.con", "nino@gmail.com"],
    ["Nino@GMIAL.com", "Nino@gmail.com"],
    ["nino@yaho.com", "nino@yahoo.com"],
    ["nino@iclod.com", "nino@icloud.com"],
    ["nino@mail.r", "nino@mail.ru"],
  ])("suggests a fix for %s", (input, expected) => {
    expect(suggestEmailFix(input)).toBe(expected)
  })

  it.each([
    "nino@gmail.com",
    "nino@mail.com",
    "nino@ymail.com",
    "nino@iliauni.edu.ge",
    "nino@samosell.ge",
    "nino",
    "nino@",
    "",
  ])("leaves %s alone", (input) => {
    expect(suggestEmailFix(input)).toBeNull()
  })
})

async function fillRegister(email: string) {
  render(<RegisterForm nextPath="/dashboard/listings/new" />)
  type(screen.getByLabelText("ელფოსტა"), email)
  type(screen.getByLabelText("პაროლი"), "password123")
  type(screen.getByLabelText("გაიმეორე პაროლი"), "password123")
}

describe("Register with a mistyped mail provider", () => {
  it("offers the fix and applies it", async () => {
    await fillRegister("nino@gmai.com")
    expect(screen.getByText("nino@gmail.com")).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "გაასწორე" }))
    expect(screen.getByLabelText("ელფოსტა")).toHaveValue("nino@gmail.com")
    expect(screen.queryByRole("button", { name: "გაასწორე" })).not.toBeInTheDocument()
  })

  it("stops the first press and registers the address as typed on the second", async () => {
    await fillRegister("nino@gmai.com")
    fireEvent.click(screen.getByRole("button", { name: "რეგისტრაცია" }))
    await flush()
    expect(auth.signUp).not.toHaveBeenCalled()
    expect(screen.getByText(/ელფოსტა გადაამოწმე/)).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "რეგისტრაცია" }))
    await flush()
    expect(auth.signUp).toHaveBeenCalledWith(expect.objectContaining({ email: "nino@gmai.com" }))
  })

  it("does not stop a correct address", async () => {
    await fillRegister("nino@gmail.com")
    expect(screen.queryByRole("button", { name: "გაასწორე" })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "რეგისტრაცია" }))
    await flush()
    expect(auth.signUp).toHaveBeenCalledTimes(1)
  })
})

describe("Login after a confirmation link that no longer works", () => {
  it("asks for the address, then sends a new link without a password", async () => {
    render(<LoginForm nextPath="/dashboard/profile" confirmationLinkFailed initialError="ბმული აღარ მუშაობს" />)
    expect(screen.getByText(/ჩაწერე ზემოთ ელფოსტა/)).toBeVisible()
    expect(screen.queryByRole("button", { name: "გაგზავნე თავიდან" })).not.toBeInTheDocument()
    type(screen.getByLabelText("ელფოსტა"), "nino@example.com")
    fireEvent.click(screen.getByRole("button", { name: "გაგზავნე თავიდან" }))
    await flush()
    expect(auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "nino@example.com",
      options: { emailRedirectTo: expect.stringContaining("/auth/callback?next=%2Fdashboard%2Fprofile&flow=email_signup") },
    })
    expect(auth.signIn).not.toHaveBeenCalled()
  })

  it("shows no resend box on an ordinary login", () => {
    render(<LoginForm nextPath="/" />)
    type(screen.getByLabelText("ელფოსტა"), "nino@example.com")
    expect(screen.queryByRole("button", { name: "გაგზავნე თავიდან" })).not.toBeInTheDocument()
  })
})
