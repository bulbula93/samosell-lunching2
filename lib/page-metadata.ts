import type { Metadata } from "next"
import { absoluteUrl } from "@/lib/seo"
import { DEFAULT_SHARE_IMAGE } from "@/lib/share-image"
import { SITE_NAME } from "@/lib/site"

type PageMetadataInput = {
  title: string
  description: string
  /** Site-relative path of the page, e.g. "/sell". */
  path: string
  robots?: Metadata["robots"]
}

// Next.js replaces a parent's `alternates` and `openGraph` objects instead of
// merging them, so a page that sets only `alternates.canonical` still inherits
// the root layout's share card. Every public page builds both here so its
// canonical, og:url and share title always describe the page itself.
export function buildPageMetadata({ title, description, path, robots }: PageMetadataInput): Metadata {
  const url = absoluteUrl(path)
  return {
    title,
    description,
    alternates: { canonical: url },
    ...(robots ? { robots } : {}),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      url,
      images: [DEFAULT_SHARE_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [DEFAULT_SHARE_IMAGE],
    },
  }
}
