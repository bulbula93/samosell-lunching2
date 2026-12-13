import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import MarketplaceHeader from "@/components/layout/MarketplaceHeader"
import MobileBottomNavigation from "@/components/layout/MobileBottomNavigation"
import { ka } from "@/lib/i18n/ka"

vi.mock("@/components/dashboard/SignOutButton", () => ({
  default: () => <button type="button">გასვლა</button>,
}))

const items = [
  { label: "ქალებისთვის", href: "/catalog?category=women" },
  { label: "ვინტაჟი", href: "/catalog?category=vintage" },
]

describe("MarketplaceHeader", () => {
  it.each([false, true])("keeps the mobile sell action on the creation path (signed in: %s)", (signedIn) => {
    render(<MobileBottomNavigation userState={{ signedIn, profileLabel: "", profileImage: null, isAdmin: false, unreadNotifications: 0 }} />)
    expect(screen.getByRole("link", { name: "განცხადების დამატება" })).toHaveAttribute(
      "href", signedIn ? "/dashboard/listings/new" : "/login?next=%2Fdashboard%2Flistings%2Fnew",
    )
  })
  it("shows unread chat replies on the envelope without marking the bell unread", () => {
    render(<MarketplaceHeader items={items} userState={{ signedIn: true, profileLabel: "ნინო", profileImage: null, isAdmin: false, unreadNotifications: 0, unreadChats: 1 }} />)
    expect(screen.getByRole("link", { name: "ჩათები — 1 წაუკითხავი" })).toHaveAttribute("href", "/dashboard/chats")
    expect(screen.getByRole("link", { name: "ნოტიფიკაციები" })).toHaveAttribute("href", "/dashboard/notifications")
    expect(screen.queryByRole("link", { name: /ნოტიფიკაციები —/ })).toBeNull()
  })
  it("renders catalog, category, login, and registration links for a guest", () => {
    render(
      <MarketplaceHeader
        items={items}
        userState={{ signedIn: false, profileLabel: "", profileImage: null, isAdmin: false, unreadNotifications: 0 }}
      />,
    )

    const categories = screen.getByRole("navigation", { name: "კატეგორიები" })
    expect(categories.querySelectorAll("a > svg")).toHaveLength(items.length)
    expect(screen.getAllByRole("link", { name: ka.nav.catalog }).length).toBeGreaterThan(0)
    expect(screen.getByRole("link", { name: ka.nav.login })).toHaveAttribute("href", "/login")
    expect(screen.getByRole("link", { name: ka.nav.register })).toHaveAttribute("href", "/register")
    expect(screen.getAllByRole("link", { name: "ქალებისთვის" }).length).toBeGreaterThan(0)
    for (const link of screen.getAllByRole("link", { name: "გაყიდე" })) {
      expect(link).toHaveAttribute("href", "/login?next=%2Fdashboard%2Flistings%2Fnew")
    }
  })

  it("renders account actions from the authenticated state", () => {
    render(
      <MarketplaceHeader
        items={items}
        userState={{
          signedIn: true,
          profileLabel: "ნინო",
          profileImage: null,
          isAdmin: false,
          unreadNotifications: 0,
        }}
      />,
    )

    expect(screen.getByRole("link", { name: "ჩათები" })).toHaveAttribute("href", "/dashboard/chats")
    expect(screen.getByRole("link", { name: "ნოტიფიკაციები" })).toHaveAttribute("href", "/dashboard/notifications")
    expect(screen.getByRole("link", { name: ka.nav.favorites })).toHaveAttribute("href", "/dashboard/favorites")
    expect(screen.getByRole("link", { name: "ჩემი ანგარიში" })).toHaveAttribute("href", "/dashboard")
    expect(screen.getByRole("link", { name: "გადახდები და VIP" })).toHaveAttribute("href", "/dashboard/billing")
    // Merged or rarely used sections are reached from inside the account, not from the menu.
    for (const name of ["კაბინეტი", "შეკვეთები", "VIP განთავსება", "რეპორტები", "შენახული ძებნები"]) {
      expect(screen.queryByRole("link", { name })).not.toBeInTheDocument()
    }
    expect(screen.getByRole("button", { name: "გასვლა" })).toBeInTheDocument()
    expect(screen.getAllByText("ნინო").length).toBeGreaterThan(0)
    expect(screen.getByRole("link", { name: "პროფილი — ნინო" })).toHaveAttribute("href", "/dashboard/profile")
    expect(screen.queryByRole("link", { name: ka.nav.login })).not.toBeInTheDocument()
    for (const link of screen.getAllByRole("link", { name: "გაყიდე" })) {
      expect(link).toHaveAttribute("href", "/dashboard/listings/new")
    }
  })

  it("opens the mobile dialog, closes it with Escape, and restores focus", async () => {
    const user = userEvent.setup()
    render(
      <MarketplaceHeader
        items={items}
        userState={{ signedIn: false, profileLabel: "", profileImage: null, isAdmin: false, unreadNotifications: 0 }}
      />,
    )

    const trigger = screen.getByRole("button", { name: ka.nav.menu })
    await user.click(trigger)
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })
})
