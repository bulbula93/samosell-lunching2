import { PERFUME_BRAND_NAMES } from "@/lib/perfume-brands"
export const POPULAR_BRANDS = [
  { name: "Zara", domain: "zara.com" },
  { name: "adidas", domain: "adidas.com" },
  { name: "Nike", domain: "nike.com" },
  { name: "Mango", domain: "mango.com" },
  { name: "H&M", domain: "hm.com" },
  { name: "Bershka", domain: "bershka.com" },
  { name: "Pull&Bear", domain: "pullandbear.com" },
  { name: "Stradivarius", domain: "stradivarius.com" },
  { name: "Massimo Dutti", domain: "massimodutti.com" },
  { name: "New Balance", domain: "newbalance.com" },
  { name: "Levi's", domain: "levi.com" },
  { name: "Puma", domain: "puma.com" },
  { name: "Reebok", domain: "reebok.com" },
  { name: "Uniqlo", domain: "uniqlo.com" },
  { name: "Vans", domain: "vans.com" },
  { name: "The North Face", domain: "thenorthface.com" },
  { name: "Lacoste", domain: "lacoste.com" },
  { name: "Calvin Klein", domain: "calvinklein.com" },
  { name: "Gucci", domain: "gucci.com" },
  { name: "Prada", domain: "prada.com" },
] as const

export const POPULAR_BRAND_NAMES = POPULAR_BRANDS.map((brand) => brand.name)


/**
 * Curated brand names the listing form offers even before a `brands` row
 * exists. Together with the active `brands` table these are the standard brand
 * list; anything else is entered as "სხვა" (no brand).
 */
export const CURATED_BRAND_NAMES: readonly string[] = Array.from(
  new Set<string>([...POPULAR_BRAND_NAMES, ...PERFUME_BRAND_NAMES]),
)

function brandKey(value: string) {
  return value.trim().replace(/\s+/g, " ").replace(/[.\s]+$/, "").toLocaleLowerCase("en-US")
}

/** Curated spelling of a brand name, or null when it is not on the curated list. */
export function standardBrandName(value: string): string | null {
  const key = brandKey(value)
  if (!key) return null
  return CURATED_BRAND_NAMES.find((name) => brandKey(name) === key) ?? null
}

/** Free text that clearly is not a brand (sizes or other attributes typed into the brand field). */
export function looksLikeNonBrandText(value: string) {
  return value.includes(":") || /\bsize\b/i.test(value) || value.includes("ზომა")
}

export const NON_STANDARD_BRAND_MESSAGE =
  "აირჩიე ბრენდი სიიდან. თუ სიაში არ არის, აირჩიე „სხვა“ — ზომა და ფერი ცალკე ველებში მიუთითე."
