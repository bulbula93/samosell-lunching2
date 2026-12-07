import { notFound } from "next/navigation"
import CatalogView from "../../catalog-view"
import { getCatalogSubcategory, isCatalogCategory } from "@/lib/catalog-urls"
import { LANDING_PARAM, type CatalogPageParams } from "@/lib/catalog-seo"
import { buildServerCatalogMetadata } from "@/lib/catalog-seo-server"

type Props = {
  params: Promise<{ category: string; subcategory: string }>
  searchParams?: Promise<CatalogPageParams>
}

async function resolveParams(props: Props): Promise<CatalogPageParams> {
  const { category, subcategory: slug } = await props.params
  const subcategory = isCatalogCategory(category) ? getCatalogSubcategory(category, slug) : null
  if (!subcategory) notFound()
  const { [LANDING_PARAM]: _ignored, ...search } = (await props.searchParams) ?? {}
  void _ignored
  // The path decides category and sub-category; a conflicting query value is kept
  // only as a non-canonical marker so the page is never indexed in that state.
  const conflicts: CatalogPageParams = {}
  if (search.category !== undefined) conflicts.category_query = search.category
  if (search[subcategory.filterKey] !== undefined) conflicts[`${subcategory.filterKey}_query`] = search[subcategory.filterKey]
  return {
    ...search,
    ...conflicts,
    category: subcategory.parent,
    [subcategory.filterKey]: subcategory.filterValue,
    [LANDING_PARAM]: `${subcategory.parent}/${subcategory.slug}`,
  }
}

export async function generateMetadata(props: Props) {
  return buildServerCatalogMetadata(await resolveParams(props))
}

export default async function SubcategoryPage(props: Props) {
  return <CatalogView params={await resolveParams(props)} />
}
