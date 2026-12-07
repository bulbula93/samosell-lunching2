import CatalogView from "./catalog-view"
import { LANDING_PARAM, type CatalogPageParams } from "@/lib/catalog-seo"
import { buildServerCatalogMetadata } from "@/lib/catalog-seo-server"

type Props = { searchParams?: Promise<CatalogPageParams> }

// The landing marker is set by routes only; never trust it from the URL.
async function sanitize(searchParams?: Promise<CatalogPageParams>) {
  const { [LANDING_PARAM]: _ignored, ...params } = (await searchParams) ?? {}
  void _ignored
  return params
}

export async function generateMetadata({ searchParams }: Props) {
  return buildServerCatalogMetadata(await sanitize(searchParams))
}

export default async function CatalogPage({ searchParams }: Props) {
  return <CatalogView params={await sanitize(searchParams)} />
}
