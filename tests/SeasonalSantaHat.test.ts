import { describe, expect, it } from "vitest"
import { isSantaHatSeason } from "@/lib/seasonal"

// Times are UTC; Tbilisi is UTC+4.
describe("isSantaHatSeason", () => {
  it("is on through December and until 14 January (Tbilisi time)", () => {
    expect(isSantaHatSeason(new Date("2026-12-01T00:00:00+04:00"))).toBe(true)
    expect(isSantaHatSeason(new Date("2026-12-25T12:00:00Z"))).toBe(true)
    expect(isSantaHatSeason(new Date("2027-01-07T12:00:00Z"))).toBe(true)
    expect(isSantaHatSeason(new Date("2027-01-14T23:59:00+04:00"))).toBe(true)
  })

  it("is off outside the season", () => {
    expect(isSantaHatSeason(new Date("2026-11-30T23:59:00+04:00"))).toBe(false)
    expect(isSantaHatSeason(new Date("2027-01-15T00:00:00+04:00"))).toBe(false)
    expect(isSantaHatSeason(new Date("2027-07-01T12:00:00Z"))).toBe(false)
  })

  it("switches at Tbilisi midnight, not UTC midnight", () => {
    // 30 Nov 21:00 UTC = 1 Dec 01:00 Tbilisi
    expect(isSantaHatSeason(new Date("2026-11-30T21:00:00Z"))).toBe(true)
    // 14 Jan 21:00 UTC = 15 Jan 01:00 Tbilisi
    expect(isSantaHatSeason(new Date("2027-01-14T21:00:00Z"))).toBe(false)
  })
})
