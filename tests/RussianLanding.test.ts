import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { buildSeoGuideMetadata, buildSeoGuideStructuredData, SEO_GUIDES } from "@/lib/seo-guides"
import { RU_LANDING } from "@/lib/seo-ru"

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8")

describe("Russian landing page /ru", () => {
  it("is indexable, self-canonical and Russian in OG + JSON-LD", () => {
    const metadata = buildSeoGuideMetadata(RU_LANDING)
    expect(metadata.alternates?.canonical).toBe("https://samosell.ge/ru")
    expect(metadata.alternates?.languages).toBeUndefined()
    expect(metadata.robots).toEqual({ index: true, follow: true })
    expect((metadata.openGraph as { locale?: string }).locale).toBe("ru_RU")
    const json = JSON.stringify(buildSeoGuideStructuredData(RU_LANDING))
    expect(json).toContain('"inLanguage":"ru"')
    expect(json).toContain('"name":"Главная"')
    expect(json).toContain('"@type":"FAQPage"')
  })

  it("keeps Georgian guides Georgian", () => {
    const json = JSON.stringify(buildSeoGuideStructuredData(SEO_GUIDES.sellFast))
    expect(json).toContain('"inLanguage":"ka-GE"')
    expect((buildSeoGuideMetadata(SEO_GUIDES.sellFast).openGraph as { locale?: string }).locale).toBe("ka_GE")
  })

  it("is static, discoverable and allowed in the read-only preview", () => {
    const page = read("app/ru/page.tsx")
    expect(page).not.toMatch(/force-dynamic|supabase|cookies\(/)
    expect(read("app/sitemap.ts")).toContain("/ru`")
    expect(read("components/layout/SiteFooter.tsx")).toContain('href: "/ru"')
    expect(read("proxy.ts")).toContain('"/ru"')
  })

  it("only links to existing public routes", () => {
    const hrefs = [RU_LANDING.primaryCta.href, RU_LANDING.secondaryCta.href, ...RU_LANDING.relatedLinks.map((l) => l.href)]
    for (const href of hrefs) expect(["/sell", "/catalog", "/catalog/women", "/stores"]).toContain(href)
  })
})
