import CatalogView from "@/app/catalog/catalog-view"
import { type CatalogPageParams } from "@/lib/catalog-seo"
import { buildServerCatalogMetadata } from "@/lib/catalog-seo-server"
import { setRequestLocale } from "@/lib/i18n/server"

type Props = { searchParams?: Promise<CatalogPageParams> }

export async function generateMetadata({ searchParams }: Props) {
  return buildServerCatalogMetadata((await searchParams) ?? {}, "ru")
}

export default async function RussianCatalogPage({ searchParams }: Props) {
  setRequestLocale("ru")
  return <CatalogView params={(await searchParams) ?? {}} />
}
