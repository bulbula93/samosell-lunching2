import { describe, expect, it } from "vitest"
import { applyCatalogFilters, catalogSectionClause, getCatalogDatabaseFilters, resolveCatalogState, usesSizeAudience } from "@/lib/catalog-page"
import { sizePreferenceHref } from "@/lib/size-preferences"

function recorder() {
  const calls: Array<[string, ...unknown[]]> = []
  const q: Record<string, (...a: unknown[]) => unknown> = {}
  for (const m of ["or", "eq", "gte", "lte", "ilike", "in"]) q[m] = (...a: unknown[]) => { calls.push([m, ...a]); return q }
  return { q, calls }
}

describe("section pages (women / men / kids)", () => {
  it.each([
    ["shoes:35", "and(gender.neq.kids,or(category_slug.is.null,category_slug.neq.kids))"],
    ["kids_shoes:35", "gender.eq.kids,category_slug.eq.kids"],
  ])("keeps the audience of %s from the shortcut through the catalog query", (saved, clause) => {
    const url = new URL(sizePreferenceHref(saved), "https://samosell.ge")
    const { filters, currentPath } = resolveCatalogState(Object.fromEntries(url.searchParams))
    expect(currentPath).toContain("gender=")
    expect(usesSizeAudience(getCatalogDatabaseFilters(filters), filters.size)).toBe(true)
    const { q, calls } = recorder()
    applyCatalogFilters(q, filters)
    expect(calls).toEqual([["eq", "size_label", "35"], ["or", clause]])
  })

  it.each([
    ["women", "gender.eq.women,category_slug.eq.women,and(gender.eq.unisex,or(category_slug.is.null,category_slug.not.in.(men,kids)))"],
    ["men", "gender.eq.men,category_slug.eq.men,and(gender.eq.unisex,or(category_slug.is.null,category_slug.not.in.(women,kids)))"],
    ["kids", "gender.eq.kids,category_slug.eq.kids"],
  ])("/catalog/%s matches gender OR section category (+ unisex for adults)", (section, clause) => {
    const filters = { category: section }
    const db = getCatalogDatabaseFilters(filters)
    expect(db).toMatchObject({ section, gender: "" })
    const { q, calls } = recorder()
    applyCatalogFilters(q as never, filters)
    expect(calls).toContainEqual(["or", clause])
    expect(calls.some(c => c[0] === "eq" && c[1] === "gender")).toBe(false)
  })

  it("men + footwear item type keeps the keyword filter and includes unisex shoes", () => {
    const filters = { category: "men", item_type: "footwear" }
    const { q, calls } = recorder()
    applyCatalogFilters(q as never, filters)
    const orCalls = calls.filter(c => c[0] === "or").map(c => String(c[1]))
    expect(orCalls.some(c => c.includes("title.ilike.%ფეხსაცმელი%"))).toBe(true)
    expect(orCalls).toContain(catalogSectionClause("men"))
  })

  it("an explicit gender filter without a section still filters by gender only", () => {
    const filters = { category: "footwear", gender: "kids" }
    const db = getCatalogDatabaseFilters(filters)
    expect(db.section).toBe("")
    const { q, calls } = recorder()
    applyCatalogFilters(q as never, filters)
    expect(calls).toContainEqual(["eq", "gender", "kids"])
  })
})
