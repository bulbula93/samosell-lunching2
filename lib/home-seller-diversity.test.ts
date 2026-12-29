import { describe, it } from "vitest"
import assert from "node:assert/strict"
import type { CatalogListing } from "@/types/marketplace"
import { diverseCards, latestCandidates, latestWithoutVisibleVip } from "./home-sections"

function cards(...names: string[]) {
  return names.map((seller_username, i) => ({ id: String(i), seller_username } as CatalogListing))
}

describe("homepage seller diversity", () => {
  it("reaches beyond a 50-item upload burst on mobile and desktop", () => {
    const pool = cards(...Array(50).fill("A"), ..."BCDEFGHIJK")
    const latest = latestWithoutVisibleVip(latestCandidates(pool, []), [])
    assert.equal(latest.length, 12)
    assert.equal(new Set(latest.slice(0, 5).map(x => x.seller_username)).size, 5)
    assert.deepEqual(latest.filter(x => x.seller_username === "A").map(x => x.id), ["0", "1"])
    assert.equal(pool[1].id, "1")
  })

  it("alternates when only two sellers are available", () => {
    const items = diverseCards(cards(..."AAAAABBBBB"))
    assert.equal(items.map(x => x.seller_username).join(""), "ABABABABAB")
  })

  it("fills from a lone seller without duplicate IDs", () => {
    const pool = cards(..."AAAAAAAAAAAA")
    assert.deepEqual(diverseCards([pool[0], ...pool]), pool.slice(0, 10))
    assert.deepEqual(diverseCards([]), [])
  })

  it("normalizes handles and does not merge unrelated anonymous items", () => {
    assert.deepEqual(diverseCards(cards("Shop", " shop ", "", "", "B")).map(x => x.id), ["0","2","3","4","1"])
  })

  it("keeps the first ten VIPs out of latest and restores expired cards", () => {
    const pool = cards(..."ABCDEFGHIJKLMNOPQRSTUVWXYZ")
    const vip = pool.slice(0, 12)
    const cached = latestCandidates(pool, vip)
    assert.equal(cached.length, 24)
    assert.deepEqual(latestWithoutVisibleVip(cached, vip), pool.slice(10, 22))
    assert.deepEqual(latestWithoutVisibleVip(cached, vip.slice(1)), [pool[0], ...pool.slice(11, 22)])
  })
})
