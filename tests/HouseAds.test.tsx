import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { selectActiveAds, type AdRecord } from "@/lib/ads"
import { HOUSE_AD_PRIORITY_CEILING } from "@/lib/admin-ads"

const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8")
const ad = (id: string, priority: number): AdRecord => ({
  id, placement_key: "catalog_top_left", title: id, description: null, image_url: null,
  target_url: "/sell", is_active: true, starts_at: null, ends_at: null, priority,
  advertiser_name: null, created_at: "2026-12-01T00:00:00Z",
})

describe("SamoSell house ads", () => {
  it("house-ad images ship as static files", () => {
    for (const f of ["sell-free", "vip", "stores"]) expect(existsSync(join(process.cwd(), "public", "ads", "house", `${f}.webp`))).toBe(true)
  })

  it("a paid ad (priority 0) always outranks a house ad (negative priority)", () => {
    const picked = selectActiveAds([ad("house", -10), ad("paid", 0)], ["catalog_top_left", "catalog_top_right"])
    expect(picked.catalog_top_left?.id).toBe("paid")
    expect(HOUSE_AD_PRIORITY_CEILING).toBe(0)
  })

  it("house ads never take a home seat (admin launch check and paid approval)", () => {
    expect(read("app", "admin", "ads", "actions.ts")).toContain('.gte("priority", HOUSE_AD_PRIORITY_CEILING)')
    const sql = read("supabase", "migrations", "20261211160000_house_ads_do_not_take_home_seats.sql")
    const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n")
    expect(code.match(/a\.priority >= 0/g)).toHaveLength(2)
  })
})
