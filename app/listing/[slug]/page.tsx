import type { Metadata } from "next"
import ListingView, { buildListingRouteMetadata, type ListingDetailsSearchParams } from "./listing-view"

type Props = {
  params: Promise<{ slug: string }>
  searchParams?: Promise<ListingDetailsSearchParams>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  return buildListingRouteMetadata(slug, "ka")
}

export default async function ListingDetailsPage({ params, searchParams }: Props) {
  const { slug } = await params
  return <ListingView slug={slug} query={(await searchParams) ?? {}} locale="ka" />
}
