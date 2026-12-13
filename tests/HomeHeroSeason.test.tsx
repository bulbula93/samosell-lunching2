import { render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import HomeSearchHeroSection from "@/components/home/HomeSearchHeroSection"

describe("Home hero seasonal decoration", () => {
  afterEach(() => vi.useRealTimers())

  it("shows the New Year image, decor and badge in season", () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-20T12:00:00+04:00"))
    const { container, getByText } = render(<HomeSearchHeroSection featuredItems={[]} />)
    expect(container.querySelector('img[src="/brand/samosell-hero-bg-newyear.jpg"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="hero-new-year-decor"]')).toHaveAttribute("aria-hidden", "true")
    expect(getByText(/საახალწლო საჩუქრები/)).toBeInTheDocument()
  })

  it("falls back to the regular hero outside the season", () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2027-03-01T12:00:00+04:00"))
    const { container, queryByText } = render(<HomeSearchHeroSection featuredItems={[]} />)
    expect(container.querySelector('img[src="/brand/samosell-hero-bg.jpg"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="hero-new-year-decor"]')).toBeNull()
    expect(queryByText(/საახალწლო საჩუქრები/)).toBeNull()
  })
})
