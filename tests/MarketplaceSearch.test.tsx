import { RECENT_SEARCHES_KEY, saveBrowserConsent, writePreference } from "@/lib/browser-preferences"
import { act, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"
import MarketplaceSearch from "@/components/layout/MarketplaceSearch"

describe("marketplace search state", () => {
  beforeEach(() => {
    window.history.replaceState({}, "", "/")
    saveBrowserConsent(false, false)
    window.localStorage.clear()
    document.cookie = "samosell_browser_consent=; Max-Age=0; Path=/"
  })

  it("does not keep searches before consent or with necessary cookies only", () => {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(["private"]))
    const { container } = render(<MarketplaceSearch defaultValue="coat" />)
    const form = container.querySelector("form")!
    form.addEventListener("submit", event => event.preventDefault())
    fireEvent.submit(form)
    expect(localStorage.getItem(RECENT_SEARCHES_KEY)).toBeNull()
    act(() => { saveBrowserConsent(false, false) })
    fireEvent.submit(form)
    expect(localStorage.getItem(RECENT_SEARCHES_KEY)).toBeNull()
    act(() => { saveBrowserConsent(true, false) })
    fireEvent.submit(form)
    expect(JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY)!).data).toEqual(["coat"])
    act(() => { saveBrowserConsent(false, false) })
    expect(localStorage.getItem(RECENT_SEARCHES_KEY)).toBeNull()
  })

  it("distinguishes filtered suggestions from searching all listings", () => {
    window.history.replaceState({}, "", "/catalog/women?min_price=40&page=2&search_id=old")
    render(<MarketplaceSearch defaultValue="coat" />)
    fireEvent.focus(screen.getByRole("searchbox"))
    expect(screen.getByRole("link", {name: /მოძებნე/})).toHaveAttribute("href", "/catalog/women?q=coat&min_price=40")
    expect(screen.getByRole("link", {name: /ყველა განცხადებაში/})).toHaveAttribute("href", "/catalog?q=coat")
  })

  it("preserves edits across rerenders and resets on a changed route query", async () => {
    const user = userEvent.setup()
    const { rerender } = render(<MarketplaceSearch defaultValue="coat" />)
    const input = screen.getByRole("searchbox")
    await user.type(input, " vintage")
    rerender(<MarketplaceSearch defaultValue="coat" />)
    expect(input).toHaveValue("coat vintage")
    rerender(<MarketplaceSearch defaultValue="dress" />)
    expect(input).toHaveValue("dress")
  })

  it("reads fresh recent searches on focus, including changes after mount", () => {
    saveBrowserConsent(true, false)
    render(<MarketplaceSearch />)
    act(() => { writePreference(RECENT_SEARCHES_KEY, ["unique recent coat"]) })
    fireEvent.focus(screen.getByRole("searchbox"))
    expect(screen.getByRole("link", { name: /unique recent coat/ })).toHaveAttribute("href", "/catalog?q=unique%20recent%20coat")
    fireEvent.blur(screen.getByRole("searchbox"))
    act(() => { writePreference(RECENT_SEARCHES_KEY, ["fresh dress"]) })
    fireEvent.focus(screen.getByRole("searchbox"))
    expect(screen.queryByRole("link", { name: /unique recent coat/ })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: /fresh dress/ })).toBeInTheDocument()
  })

  it("keeps the catalog section and selected filters when searching from a catalog page", () => {
    window.history.pushState({}, "", "/catalog/women?min_price=10&vip=1&page=3&q=old")
    const { container } = render(<MarketplaceSearch />)
    const form = container.querySelector("form") as HTMLFormElement
    form.addEventListener("submit", (event) => event.preventDefault())
    fireEvent.submit(form)
    expect(form.getAttribute("action")).toBe("/catalog/women")
    const kept = Array.from(form.querySelectorAll("input[data-kept-filter]")).map((node) => [
      (node as HTMLInputElement).name,
      (node as HTMLInputElement).value,
    ])
    expect(kept).toEqual([
      ["min_price", "10"],
      ["vip", "1"],
    ])
  })

  it("searches the whole catalog from a non-catalog page", () => {
    window.history.pushState({}, "", "/seller/someone?min_price=10")
    const { container } = render(<MarketplaceSearch />)
    const form = container.querySelector("form") as HTMLFormElement
    form.addEventListener("submit", (event) => event.preventDefault())
    fireEvent.submit(form)
    expect(form.getAttribute("action")).toBe("/catalog")
    expect(form.querySelectorAll("input[data-kept-filter]")).toHaveLength(0)
  })

  it("remains usable when recent-search storage is invalid", () => {
    window.localStorage.setItem("samosell:recent-searches", "invalid json")
    render(<MarketplaceSearch />)
    fireEvent.focus(screen.getByRole("searchbox"))
    expect(screen.getByRole("searchbox")).toHaveValue("")
  })

  it("moves through suggestions with arrows and dismisses with Escape without losing the query", async () => {
    const user = userEvent.setup()
    render(<MarketplaceSearch />)
    const input = screen.getByRole("searchbox")
    await user.type(input, "Zara")
    const links = screen.getAllByRole("link")
    await user.keyboard("{ArrowDown}")
    expect(links[0]).toHaveFocus()
    await user.keyboard("{ArrowDown}")
    expect(links[1]).toHaveFocus()
    await user.keyboard("{ArrowUp}{ArrowUp}")
    expect(input).toHaveFocus()
    await user.keyboard("{ArrowUp}")
    expect(links.at(-1)).toHaveFocus()
    await user.keyboard("{Escape}")
    expect(input).toHaveFocus()
    expect(input).toHaveValue("Zara")
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
    expect(input).not.toHaveAttribute("aria-controls")
    await user.keyboard("{ArrowDown}")
    expect(screen.getAllByRole("link").length).toBeGreaterThan(0)
  })

  it("clears the query in place and closes suggestions when focus leaves search", async () => {
    const user = userEvent.setup()
    render(<><MarketplaceSearch /><button>Outside search</button></>)
    const input = screen.getByRole("searchbox")
    await user.type(input, "Zara")
    await user.click(screen.getByRole("button", { name: "საძიებო ტექსტის გასუფთავება" }))
    expect(input).toHaveValue("")
    expect(input).toHaveFocus()
    expect(screen.queryByRole("button", { name: "საძიებო ტექსტის გასუფთავება" })).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Outside search" }))
    expect(screen.queryByRole("link")).not.toBeInTheDocument()
  })
})
