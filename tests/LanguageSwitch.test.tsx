import { readFileSync } from "node:fs"
import { join } from "node:path"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import LanguageSwitch from "@/components/layout/LanguageSwitch"

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8")

describe("LanguageSwitch", () => {
  it("links Georgian pages to /ru", () => {
    render(<LanguageSwitch current="ka" />)
    const link = screen.getByRole("link", { name: "Русская версия" })
    expect(link.getAttribute("href")).toBe("/ru")
    expect(link.getAttribute("hreflang")).toBe("ru")
    expect(link.textContent).toContain("RU")
  })

  it("links /ru back to the Georgian home page", () => {
    render(<LanguageSwitch current="ru" />)
    const link = screen.getByRole("link", { name: "ქართული ვერსია" })
    expect(link.getAttribute("href")).toBe("/")
    expect(link.textContent).toContain("ქარ")
  })

  it("is rendered next to the logo in both headers", () => {
    expect(read("components/layout/MarketplaceHeader.tsx")).toContain('<LanguageSwitch current="ka" />')
    expect(read("components/layout/RuSiteHeader.tsx")).toContain('<LanguageSwitch current="ru" />')
  })
})
