import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import SiteFooter from "@/components/layout/SiteFooter"

vi.mock("@/components/privacy/BrowserConsentPanel", () => ({ BrowserSettingsButton: () => null }))
vi.mock("@/components/payments/PaymentMethodMarks", () => ({ default: () => null }))

describe("SiteFooter locale", () => {
  it("renders Georgian by default", () => {
    const { container } = render(<SiteFooter />)
    expect(container.querySelector("footer")?.getAttribute("lang")).toBe("ka")
    expect(screen.getAllByText("მიწოდება").length).toBeGreaterThan(0)
  })

  it("renders Russian copy for locale=ru", () => {
    const { container } = render(<SiteFooter locale="ru" />)
    expect(container.querySelector("footer")?.getAttribute("lang")).toBe("ru")
    expect(screen.getAllByText("Доставка").length).toBeGreaterThan(0)
    expect(screen.getAllByText("Продать вещь").length).toBeGreaterThan(0)
    expect(container.textContent).not.toContain("მიწოდება")
  })
})
