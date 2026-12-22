import { describe, expect, it } from "vitest"
import { metadata as homeMetadata } from "@/app/page"
import { SITE_TAGLINE } from "@/lib/site"

const TAGLINE = "ახალი და მეორადი ტანსაცმლის ონლაინ პლატფორმა"

describe("brand tagline", () => {
  it("uses the platform wording, never 'ონლაინ ბაზარი'", () => {
    expect(SITE_TAGLINE).toBe(TAGLINE)
    const og = homeMetadata.openGraph as { title?: string }
    const twitter = homeMetadata.twitter as { title?: string }
    expect(og.title).toBe(`SamoSell — ${TAGLINE}`)
    expect(twitter.title).toBe(`SamoSell — ${TAGLINE}`)
    for (const value of [SITE_TAGLINE, og.title, twitter.title]) expect(value).not.toMatch(/ბაზარ/)
  })
})
