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
    ["/ads/house/stores.webp", "/ads/house/stores-screen.webp", "/brand/samosell-ad-bg.jpg"],
    ["/ads/house/sell-free.webp", "/ads/house/sell-free-screen.webp", "/brand/samosell-hero-bg.jpg"],
    ["/ads/house/vip.webp", "/ads/house/vip-screen.webp", "/brand/samosell-hero-bg.jpg"],
  ])("puts %s's straightened screen in a CSS phone frame into a brand room scene", (image, phone, scene) => {
    const { container } = render(<AdBanner ad={ad(image)} pagePath="/" variant="wide" />)
    const srcs = [...container.querySelectorAll("img")].map((img) => decodeURIComponent(img.getAttribute("src") ?? ""))
    expect(srcs.some((src) => src.includes(scene))).toBe(true)
    expect(srcs.some((src) => src.includes(phone))).toBe(true)
    for (const img of container.querySelectorAll("img")) expect(img).toHaveAttribute("alt", "")
    for (const file of [phone, scene]) expect(existsSync(join(process.cwd(), "public", file))).toBe(true)
    expect(screen.getByRole("link", { name: "შეთავაზების ნახვა" })).toHaveAttribute("rel", "sponsored noopener noreferrer")
  })

  it("leaves partner and paid ads on their own artwork", () => {
    const { container } = render(<AdBanner ad={ad("https://example.com/partner.jpg")} pagePath="/" variant="wide" />)
    expect(container.querySelector("article")?.className).toContain("bg-[#faf5e9]")
    expect(container.innerHTML).not.toContain("-screen.webp")
  })
})
