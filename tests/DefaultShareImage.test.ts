import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { metadata as rootMetadata } from "@/app/layout"
import { metadata as homeMetadata } from "@/app/page"
import { buildCatalogMetadata } from "@/lib/catalog-seo"
import { SEO_GUIDES, buildSeoGuideMetadata } from "@/lib/seo-guides"
import { DEFAULT_SHARE_IMAGE, DEFAULT_SHARE_IMAGE_PATH } from "@/lib/share-image"

function imagesOf(value: unknown) {
  return (value as { images?: unknown[] } | undefined)?.images ?? []
}

describe("default share image", () => {
  it("is a 1200x630 PNG in public/", () => {
    const bytes = readFileSync(path.join(process.cwd(), "public", DEFAULT_SHARE_IMAGE_PATH))
    expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    expect(bytes.readUInt32BE(16)).toBe(DEFAULT_SHARE_IMAGE.width)
    expect(bytes.readUInt32BE(20)).toBe(DEFAULT_SHARE_IMAGE.height)
    expect(DEFAULT_SHARE_IMAGE).toMatchObject({ width: 1200, height: 630, type: "image/png" })
    expect(DEFAULT_SHARE_IMAGE.url).toBe(`https://samosell.ge${DEFAULT_SHARE_IMAGE_PATH}`)
    expect(DEFAULT_SHARE_IMAGE.alt).toMatch(/[\u10D0-\u10FF]/)
  })

  it("is the fallback for pages without their own image", () => {
    expect(imagesOf(rootMetadata.openGraph)).toEqual([DEFAULT_SHARE_IMAGE])
    expect(imagesOf(rootMetadata.twitter)).toEqual([DEFAULT_SHARE_IMAGE])
    expect(imagesOf(homeMetadata.openGraph)).toEqual([DEFAULT_SHARE_IMAGE])
    expect(imagesOf(homeMetadata.twitter)).toEqual([DEFAULT_SHARE_IMAGE])
    const catalog = buildCatalogMetadata()
    expect(imagesOf(catalog.openGraph)).toEqual([DEFAULT_SHARE_IMAGE])
    expect(imagesOf(catalog.twitter)).toEqual([DEFAULT_SHARE_IMAGE])
    const guide = buildSeoGuideMetadata(SEO_GUIDES.sellFast)
    expect(imagesOf(guide.openGraph)).toEqual([DEFAULT_SHARE_IMAGE])
    expect(imagesOf(guide.twitter)).toEqual([DEFAULT_SHARE_IMAGE])
  })
})
