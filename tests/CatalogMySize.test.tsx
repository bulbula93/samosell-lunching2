import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import CatalogLandingFilters from "@/components/listings/CatalogLandingFilters"
import { catalogSavedSizes, catalogSizeGroup, MY_SIZE } from "@/lib/catalog-my-size"
import { applyCatalogFilters, getCatalogPath, resolveCatalogState } from "@/lib/catalog-page"

const saved = ["clothing:M", "shoes:42", "clothing:S", "kids:104", "bottoms:W28", "kids_shoes:35", "clothing:M"]
const options = { categories: [], colors: [], cities: [], sizes: [{ label: "L", group_name: "clothing" }] }
const state = resolveCatalogState({ category: "women", q: "dress", brand: "Zara", min_price: "20", sort: "price_asc", page: "4" })
const values = { ...state.filters, sort: state.sort }

describe("catalog My Size", () => {
  it.each([
    ["women", "", "", "", ["S", "M"]],
    ["men", "", "", "", ["S", "M"]],
    ["women", "", "jeans", "", ["W28"]],
    ["men", "trousers", "", "", ["W28"]],
    ["footwear", "", "boots", "", ["42"]],
    ["women", "footwear", "", "", ["42"]],
    ["kids", "", "", "", ["104"]],
    ["kids", "footwear", "", "", ["35"]],
    ["footwear", "", "", "kids", ["35"]],
    ["perfume", "", "", "", []],
    ["accessories", "", "", "", []],
    ["women", "bags", "", "", []],
  ] as const)("selects the right sizes for %s/%s/%s/%s", (category, item_type, topic, gender, expected) => {
    const group = catalogSizeGroup({ category, item_type, topic, gender })
    expect(catalogSavedSizes(group, saved)).toEqual(expected)
  })

  it("keeps filters and sort, resets pagination and keeps saved labels private", async () => {
    const user = userEvent.setup()
    const mySizes = ["S", "M"]
    const { container, rerender } = render(<CatalogLandingFilters {...options} values={values} mySizes={mySizes} />)
    const link = screen.getByRole("link", { name: "ჩემი ზომა · S, M" })
    const url = new URL(link.getAttribute("href")!, "https://samosell.ge")
    expect(url.pathname).toBe("/catalog/women")
    expect(Object.fromEntries(url.searchParams)).toEqual({ size: "mine", q: "dress", brand: "Zara", min_price: "20", sort: "price_asc" })
    const active = { ...values, size: MY_SIZE }
    rerender(<CatalogLandingFilters {...options} values={active} mySizes={mySizes} />)
    const remove = screen.getByRole("link", { name: /ჩემი ზომა .* ფილტრის მოხსნა/ })
    expect(remove).toHaveAttribute("aria-current", "true")
    url.searchParams.delete("size")
    expect(remove).toHaveAttribute("href", url.pathname + url.search)
    expect(getCatalogPath(resolveCatalogState(active).queryParams, 2)).toContain("size=mine")
    await user.click(screen.getByRole("button", { name: /^ფილტრები/ }))
    const forms = [container.querySelector("form")!, screen.getByRole("dialog").querySelector("form")!]
    for (const form of forms) {
      expect(new FormData(form).getAll("size")).toEqual(["mine"])
      expect(form.textContent).not.toContain("mine")
    }
  })

  it("keeps longer selections compact while announcing every size", () => {
    render(<CatalogLandingFilters {...options} values={values} mySizes={["S", "M", "L", "XL"]} />)
    const shortcut = screen.getByRole("link", { name: "ჩემი ზომა · S, M, L, XL" })
    expect(shortcut).toHaveTextContent("S, M +2")
    expect(shortcut).not.toHaveAttribute("aria-current")
  })

  it("keeps the setup button visible to guests even with a removable shared filter", () => {
    const { rerender } = render(<CatalogLandingFilters {...options} values={values} />)
    const setup = () => screen.getByRole("link", { name: "ჩემი ზომა — ზომების შეყვანა" })
    const login = new URL(setup().getAttribute("href")!, "https://samosell.ge")
    expect(login.pathname).toBe("/login")
    expect(login.searchParams.get("next")).toBe("/dashboard/profile?setup=sizes&category=women")
    rerender(<CatalogLandingFilters {...options} values={{ ...values, size: MY_SIZE }} />)
    expect(setup()).not.toHaveAttribute("aria-current")
    expect(screen.getByRole("link", { name: "ჩემი ზომა ფილტრის მოხსნა" }).getAttribute("href")).not.toContain("size=")
  })

  it.each(["", "footwear", "kids", "perfume", "bags", "accessories", "men"])("links directly to size entry without a matching size in %s", category => {
    render(<CatalogLandingFilters {...options} signedIn values={{ ...values, category }} />)
    expect(screen.getByRole("link", { name: /ჩემი ზომა/ })).toHaveAttribute(
      "href", "/dashboard/profile?setup=sizes" + (category ? "&category=" + category : ""),
    )
  })

  it("restricts the database query to all matching sizes without including kids' shoes", () => {
    const query = { in: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis() }
    applyCatalogFilters(query, { category: "footwear", size: MY_SIZE }, { mySizes: ["35", "42"] })
    expect(query.in).toHaveBeenCalledWith("size_label", ["35", "42"])
    expect(query.or).toHaveBeenCalledWith(expect.stringContaining("gender.neq.kids"))
    expect(query.eq).not.toHaveBeenCalledWith("size_label", MY_SIZE)
  })
})
