import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const css = readFileSync("app/globals.css", "utf8")

describe("global focus ring", () => {
  it("keeps the orange keyboard ring in the base layer so field utilities can override it", () => {
    const base = css.match(/@layer base \{([\s\S]*?)\n\}/)
    expect(base).not.toBeNull()
    expect(base![1]).toMatch(/:focus-visible \{\s*outline: 3px solid #f7b26a;/)

    const outsideBase = css.replace(/@layer base \{[\s\S]*?\n\}/, "")
    expect(outsideBase).not.toMatch(/(^|\n)\s*:focus-visible\s*\{/)
  })

  it("gives text fields a brand ring that follows their own shape instead of the offset orange box", () => {
    expect(css).toMatch(/textarea:focus-visible,[\s\S]*?outline: 2px solid var\(--color-brand\);\s*outline-offset: 0;/)
  })
})
