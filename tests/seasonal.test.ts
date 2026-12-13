import { describe, expect, it } from "vitest"
import { isNewYearSeason } from "@/lib/seasonal"

describe("isNewYearSeason (Tbilisi time)", () => {
  it("is on through December and until 14 January", () => {
    expect(isNewYearSeason(new Date("2026-12-01T00:00:00+04:00"))).toBe(true)
    expect(isNewYearSeason(new Date("2026-12-31T23:59:00+04:00"))).toBe(true)
    expect(isNewYearSeason(new Date("2027-01-07T12:00:00+04:00"))).toBe(true)
    expect(isNewYearSeason(new Date("2027-01-14T23:59:00+04:00"))).toBe(true)
  })
  it("is off outside the window, using local (not UTC) midnight", () => {
    expect(isNewYearSeason(new Date("2027-01-15T00:00:00+04:00"))).toBe(false)
    expect(isNewYearSeason(new Date("2026-11-30T23:59:00+04:00"))).toBe(false)
    // 30 Nov 21:00 UTC is already 1 Dec in Tbilisi
    expect(isNewYearSeason(new Date("2026-11-30T21:00:00Z"))).toBe(true)
    expect(isNewYearSeason(new Date("2026-07-01T12:00:00+04:00"))).toBe(false)
  })
})
