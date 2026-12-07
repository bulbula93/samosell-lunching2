import { notFound } from "next/navigation"
import CatalogView from "../catalog-view"
import { getCatalogLanding, isCatalogCategory } from "@/lib/catalog-urls"
import { LANDING_PARAM, type CatalogPageParams } from "@/lib/catalog-seo"
import { buildServerCatalogMetadata } from "@/lib/catalog-seo-server"

type Props = {
  params: Promise<{ category: string }>
  searchParams?: Promise<CatalogPageParams>
}

async function resolveParams(props: Props) {
  const { category } = await props.params
  if (!isCatalogCategory(category)) notFound()
  const { [LANDING_PARAM]: _ignored, ...search } = (await props.searchParams) ?? {}
  void _ignored
  // Gated sections (cosmetics) are new landings; existing categories stay as they are.
  const landing = getCatalogLanding(category)
  return {
    ...search,
    ...(search.category !== undefined ? { category_query: search.category } : {}),
    category,
    ...(landing ? { [LANDING_PARAM]: landing.key } : {}),
  }
}

export async function generateMetadata(props: Props) {
  return buildServerCatalogMetadata(await resolveParams(props))
}

export default async function CategoryPage(props: Props) {
  return <CatalogView params={await resolveParams(props)} />
}
