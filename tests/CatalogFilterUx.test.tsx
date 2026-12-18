import { fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import CatalogLandingFilters from "@/components/listings/CatalogLandingFilters"
import type { CatalogFilterValues } from "@/components/listings/CatalogFilterFields"

const options = { categories: [{ slug: "women", name: "ქალებისთვის" }], sizes: [], colors: ["შავი"], cities: ["თბილისი"] }
const values: CatalogFilterValues = {
  q: "კაბა", category: "women", item_type: "dresses", brand: "Zara", size: "", color: "", city: "",
  condition: "like_new", gender: "", vip: "", sort: "price_asc", min_price: "10", max_price: "80",
}

describe("catalog filter UX", () => {
  it("keeps extra filter choices when the compact row is folded", async () => {
    const user = userEvent.setup()
    const { container } = render(<CatalogLandingFilters {...options} values={{ ...values, item_type: "", condition: "" }} />)
    const more = screen.getByRole("button", { name: /მეტი ფილტრები/ })
    const panel = document.getElementById(more.getAttribute("aria-controls")!)!
    expect(more).toHaveAttribute("aria-expanded", "false")
    expect(panel).not.toBeVisible()
    await user.click(more)
    expect(panel).toBeVisible()
    await user.click(within(panel).getByRole("button", { name: "თითქმის ახალი" }))
    await user.click(more)
    expect(panel).not.toBeVisible()
    expect(new FormData(container.querySelector("form")!).get("condition")).toBe("like_new")
    await user.keyboard("{Enter}")
    expect(more).toHaveAttribute("aria-expanded", "true")
    expect(within(panel).getByRole("button", { name: "თითქმის ახალი", pressed: true })).toBeVisible()
  })

  it.each([
    ["adult", "ზრდასრულებისთვის", "36", "33"],
    ["kids", "ბავშვებისთვის", "33", "36"],
  ])("keeps the %s shoe filter on desktop and mobile", async (gender, audience, included, excluded) => {
    const user = userEvent.setup()
    const sizes = [
      { label: "35", group_name: "shoes" }, { label: "36", group_name: "shoes" },
      { label: "35", group_name: "kids_shoes" }, { label: "33", group_name: "kids_shoes" },
    ]
    const filters = { ...values, q: "", category: "", item_type: "", size: "35", gender }
    // The two shortcuts can share the same size and differ only in the URL's audience.
    const previous = { ...filters, gender: gender === "adult" ? "kids" : "adult" }
    const { container, rerender } = render(<CatalogLandingFilters {...options} sizes={sizes} values={previous} />)
    await user.click(screen.getByRole("button", { name: /^ფილტრები/ }))
    rerender(<CatalogLandingFilters {...options} sizes={sizes} values={filters} />)
    expect(screen.getByRole("link", { name: audience + " ფილტრის მოხსნა" })).toBeInTheDocument()
    const desktop = container.querySelector("form")!
    expect(new FormData(desktop).getAll("gender")).toEqual([gender])
    const mobile = screen.getByRole("dialog").querySelector("form")!
    expect(new FormData(mobile).getAll("gender")).toEqual([gender])
    for (const form of [desktop, mobile]) {
      expect(new FormData(form).get("size")).toBe("35")
      expect(within(form).getByText(included)).toBeInTheDocument()
      expect(within(form).queryByText(excluded)).not.toBeInTheDocument()
    }
  })

  it("uses readable condition chips and the same contextual reset on mobile and desktop", async () => {
    const user = userEvent.setup()
    render(<CatalogLandingFilters {...options} values={values} />)
    expect(screen.getByRole("link", { name: "თითქმის ახალი ფილტრის მოხსნა" })).toBeInTheDocument()
    // Search is a separate chip; it is not counted as an item filter.
    const trigger = screen.getByRole("button", { name: /ფილტრები 4 აქტიური/ })
    await user.click(trigger)
    const dialog = screen.getByRole("dialog", { name: "ფილტრები" })
    expect(within(dialog).getByText("ქალებისთვის")).toBeInTheDocument()
    const resetLinks = screen.getAllByRole("link", { name: "გასუფთავება" })
    expect(resetLinks).toHaveLength(2)
    for (const link of resetLinks) expect(link).toHaveAttribute("href", "/catalog/women?q=%E1%83%99%E1%83%90%E1%83%91%E1%83%90")
    expect(within(dialog).getByRole("button", { name: "თითქმის ახალი", pressed: true })).toBeInTheDocument()
    const form = dialog.querySelector("form")!
    expect(new FormData(form).get("sort")).toBe("price_asc")
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(document.body.style.overflow).not.toBe("hidden")
  })

  it("returns focus to a named filter after selection and closes its menu before the drawer", async () => {
    const user = userEvent.setup()
    render(<CatalogLandingFilters {...options} values={values} />)
    await user.click(screen.getByRole("button", { name: /ფილტრები 4 აქტიური/ }))
    const dialog = screen.getByRole("dialog")
    const city = within(dialog).getByText("ყველა ქალაქი", { selector: "summary span[id]" }).closest("summary")!
    expect(city).toHaveAccessibleName("მდებარეობა ყველა ქალაქი")
    await user.click(city)
    await user.click(within(dialog).getByRole("button", { name: "თბილისი" }))
    expect(city).toHaveFocus()
    expect(city).toHaveAccessibleName("მდებარეობა თბილისი")
    expect(new FormData(dialog.querySelector("form")!).get("city")).toBe("თბილისი")
    await user.click(city)
    // jsdom does not consistently focus native summary elements on click.
    fireEvent.keyDown(city, { key: "Escape" })
    expect(city.closest("details")).not.toHaveAttribute("open")
    expect(dialog).toBeInTheDocument()
    await user.click(city)
    // Also cover a native document listener running before React's handler.
    fireEvent.keyDown(document, { key: "Escape" })
    expect(city.closest("details")).not.toHaveAttribute("open")
    expect(dialog).toBeInTheDocument()
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("shows perfume-specific condition text and does not count the search as a filter", () => {
    render(<CatalogLandingFilters {...options} values={{ ...values, category: "perfume", item_type: "", brand: "", condition: "good", min_price: "", max_price: "" }} />)
    expect(screen.getByRole("link", { name: "გამოყენებული ფილტრის მოხსნა" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /ფილტრები 1 აქტიური/ })).toBeInTheDocument()
  })

  it("offers a brand filter for clothing built from brands with active listings", async () => {
    const user = userEvent.setup()
    render(<CatalogLandingFilters {...options} brands={["Zara", "Nike"]} values={{ ...values, brand: "" }} />)
    await user.click(screen.getByRole("button", { name: /^ფილტრები/ }))
    const dialog = screen.getByRole("dialog")
    const brand = within(dialog).getByText("ყველა ბრენდი", { selector: "summary span[id]" }).closest("summary")!
    expect(brand).toHaveAccessibleName("ბრენდი ყველა ბრენდი")
    await user.click(brand)
    await user.click(within(dialog).getByRole("button", { name: "Nike" }))
    expect(new FormData(dialog.querySelector("form")!).get("brand")).toBe("Nike")
  })

  it("hides the clothing brand filter when no brand has listings and none is selected", async () => {
    const user = userEvent.setup()
    render(<CatalogLandingFilters {...options} brands={[]} values={{ ...values, brand: "" }} />)
    await user.click(screen.getByRole("button", { name: /^ფილტრები/ }))
    expect(within(screen.getByRole("dialog")).queryByText("ყველა ბრენდი")).not.toBeInTheDocument()
  })
})
