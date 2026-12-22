import { absoluteUrl } from "@/lib/seo"

// Default link-preview card for pages without their own image (Messenger,
// Facebook, Instagram, X). The old /opengraph-image card rendered its Georgian
// badges without a Georgian font, so they showed as empty boxes. This one is a
// static PNG with the text drawn in FiraGO. Change the filename whenever the
// artwork changes, so Facebook and Messenger fetch it fresh instead of reusing
// their cached copy.
export const DEFAULT_SHARE_IMAGE_PATH = "/brand/og-samosell-v2.png"

export const DEFAULT_SHARE_IMAGE = {
  url: absoluteUrl(DEFAULT_SHARE_IMAGE_PATH),
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "SamoSell — ახალი და მეორადი ტანსაცმლის ონლაინ პლატფორმა. იყიდე და გაყიდე მთელ საქართველოში.",
}
