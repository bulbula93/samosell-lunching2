import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"
import { metadata as rootMetadata } from "@/app/layout"
import { buildPageMetadata } from "@/lib/page-metadata"
import { DEFAULT_SHARE_IMAGE } from "@/lib/share-image"

const APP_DIR = join(process.cwd(), "app")

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return pageFiles(full)
    return name === "page.tsx" ? [full] : []
  })
}

function read(path: string) {
  return readFileSync(join(process.cwd(), path), "utf8")
}

// Public pages that build their metadata with buildPageMetadata, by path.
const STATIC_PAGES = {
  "app/sell/page.tsx": "/sell",
  "app/advertise/page.tsx": "/advertise",
  "app/contact/page.tsx": "/contact",
  "app/faq/page.tsx": "/faq",
  "app/for-stores/page.tsx": "/for-stores",
  "app/payment-terms/page.tsx": "/payment-terms",
  "app/privacy-policy/page.tsx": "/privacy-policy",
  "app/refund-policy/page.tsx": "/refund-policy",
  "app/terms/page.tsx": "/terms",
  "app/stores/page.tsx": "/stores",
  "app/links/page.tsx": "/links",
} as const

describe("page canonical and og:url", () => {
  it("builds a self-referencing canonical and a matching og:url", () => {
    const metadata = buildPageMetadata({ title: "გაყიდე ნივთები უფასოდ", description: "აღწერა", path: "/sell" })
    expect(metadata.alternates?.canonical).toBe("https://samosell.ge/sell")
    expect(metadata.openGraph).toMatchObject({
      url: "https://samosell.ge/sell",
      title: "გაყიდე ნივთები უფასოდ",
      description: "აღწერა",
      siteName: "SamoSell",
      images: [DEFAULT_SHARE_IMAGE],
    })
    expect(metadata.twitter).toMatchObject({ title: "გაყიდე ნივთები უფასოდ", images: [DEFAULT_SHARE_IMAGE] })
    expect(metadata.robots).toBeUndefined()
  })

  it("passes robots through unchanged", () => {
    const metadata = buildPageMetadata({ title: "t", description: "d", path: "/links", robots: { index: false, follow: true } })
    expect(metadata.robots).toEqual({ index: false, follow: true })
    expect(metadata.alternates?.canonical).toBe("https://samosell.ge/links")
  })

  it("does not give every page the homepage canonical or og:url from the root layout", () => {
    expect(rootMetadata.alternates?.canonical).toBeUndefined()
    expect((rootMetadata.openGraph as { url?: unknown } | undefined)?.url).toBeUndefined()
  })

  it("uses the page's own path on each static public page", () => {
    for (const [file, path] of Object.entries(STATIC_PAGES)) {
      const source = read(file)
      expect(source, file).toContain("buildPageMetadata(")
      expect(source, file).toContain(`path: "${path}"`)
    }
  })

  it("never sets a canonical without a matching openGraph block", () => {
    // Next.js replaces the parent's openGraph object rather than merging it,
    // so a page that sets only a canonical shares with the root layout's card.
    const offenders = pageFiles(APP_DIR)
      .filter((file) => {
        const source = readFileSync(file, "utf8")
        return /canonical:\s*(?!null)/.test(source) && !source.includes("openGraph")
      })
      .map((file) => relative(process.cwd(), file))
    expect(offenders).toEqual([])
  })
})
