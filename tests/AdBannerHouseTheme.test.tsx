import { existsSync } from "node:fs"
import { join } from "node:path"
import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import AdBanner from "@/components/ads/AdBanner"
import type { AdRecord } from "@/lib/ads"

vi.mock("@/components/ads/AdImpressionTracker", () => ({ default: () => null }))

function ad(image_url: string | null): AdRecord {
  return {
    id: "a1", placement_key: "home_hero_left", title: "გახსენი მაღაზია", description: "აღწერა",
    image_url, target_url: "/for-stores", is_active: true, starts_at: null, ends_at: null,
    priority: 0, advertiser_name: "SamoSell", created_at: "2026-11-01T00:00:00Z",
  }
}

describe("SamoSell house ad colors", () => {
  it.each([
    ["/ads/house/stores.webp", "/ads/house/stores-phones.webp", "bg-[#E1F5EE]"],
    ["/ads/house/sell-free.webp", "/ads/house/sell-free-phones.webp", "bg-[#FAECE7]"],
    ["/ads/house/vip.webp", "/ads/house/vip-phones.webp", "bg-[#FAEEDA]"],
  ])("gives %s its own solid color and the cut-out phones", (image, phones, color) => {
    const { container } = render(<AdBanner ad={ad(image)} pagePath="/" variant="wide" />)
    expect(container.querySelector("article")?.className).toContain(color)
    const img = container.querySelector("img")
    expect(decodeURIComponent(img?.getAttribute("src") ?? "")).toContain(phones)
    expect(img).toHaveAttribute("alt", "")
    expect(existsSync(join(process.cwd(), "public", phones))).toBe(true)
    expect(screen.getByRole("link", { name: "შეთავაზების ნახვა" })).toHaveAttribute("rel", "sponsored noopener noreferrer")
  })

  it("leaves partner and paid ads on their own artwork", () => {
    const { container } = render(<AdBanner ad={ad("https://example.com/partner.jpg")} pagePath="/" variant="wide" />)
    expect(container.querySelector("article")?.className).toContain("bg-[#faf5e9]")
    expect(container.innerHTML).not.toContain("-phones.webp")
  })
})
