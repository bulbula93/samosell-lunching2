import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, expect, it } from "vitest"
import ChatPhoto from "@/components/chat/ChatPhoto"

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")) }
})

it("opens inside the page, zooms and closes, without a link to the file", () => {
  const { container } = render(<ChatPhoto src="/api/chats/media/1" alt="ფოტო" />)
  expect(container.querySelector("a")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "ფოტოს სრულ ზომაზე გახსნა" }))
  const dialog = screen.getByRole("dialog", { name: "ფოტო" })
  fireEvent.click(screen.getByRole("button", { name: "ფოტოს გადიდება" }))
  expect(dialog.querySelector("img")!.parentElement!.style.width).toBe("250%")
  fireEvent.click(screen.getByRole("button", { name: "ფოტოს დაპატარავება" }))
  expect(dialog.querySelector("img")!.parentElement!.style.width).toBe("100%")
  fireEvent.click(screen.getByRole("button", { name: "ფოტოს დახურვა" }))
  expect(screen.queryByRole("dialog")).toBeNull()
})

it("pinch zooms the photo within limits", () => {
  render(<ChatPhoto src="/api/chats/media/1" alt="ფოტო" />)
  fireEvent.click(screen.getByRole("button", { name: "ფოტოს სრულ ზომაზე გახსნა" }))
  const canvas = screen.getByRole("dialog").querySelector("img")!.parentElement!
  const scroller = canvas.parentElement!
  const at = (gap: number) => ({ touches: [{ clientX: 0, clientY: 0 }, { clientX: gap, clientY: 0 }] })
  fireEvent.touchStart(scroller, at(100))
  expect(fireEvent.touchMove(scroller, at(200))).toBe(false)
  expect(canvas.style.width).toBe("200%")
  fireEvent.touchMove(scroller, at(5000))
  expect(canvas.style.width).toBe("500%")
  fireEvent.touchMove(scroller, at(5))
  expect(canvas.style.width).toBe("100%")
})
