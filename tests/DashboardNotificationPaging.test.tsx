import { render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import Notifications from "@/app/dashboard/notifications/page"

vi.mock("@/components/pwa/PushPwaSettings", () => ({ default: () => null }))
vi.mock("@/app/dashboard/notifications/actions", () => ({
  markAllNotificationsReadAction: vi.fn(),
  markNotificationReadAction: vi.fn(),
  openNotificationAction: vi.fn(),
}))
vi.mock("@/lib/auth", () => ({
  requireAuthenticatedUser: async () => ({
    supabase: {
      from() {
        const rows = Array.from({ length: 401 }, (_, index) => ({
          id: String(index), title: `item-${index + 1}`, type: "offer_created",
          read_at: null, created_at: "2026-01-01",
        }))
        return {
          select() { return this },
          not() { return this },
          order() { return this },
          is() { return this },
          count: rows.length,
          range(start: number, end: number) { return { data: rows.slice(start, end + 1) } },
        }
      },
    },
  }),
}))

it("reaches the 401st notification without losing the unread filter", async () => {
  const view = (page: string) => Notifications({ searchParams: Promise.resolve({ page, filter: "unread" }) })
  const { rerender } = render(await view("10"))
  expect(screen.getByText("item-400")).toBeInTheDocument()
  expect(screen.queryByText("item-401")).toBeNull()
  expect(screen.getByRole("link", { name: /შემდეგი/ })).toHaveAttribute("href", "/dashboard/notifications?filter=unread&page=11")
  rerender(await view("11"))
  expect(screen.getByText("item-401")).toBeInTheDocument()
  expect(screen.queryByRole("link", { name: /შემდეგი/ })).toBeNull()
  expect(screen.getByRole("link", { name: /წინა/ })).toHaveAttribute("href", "/dashboard/notifications?filter=unread&page=10")
})
