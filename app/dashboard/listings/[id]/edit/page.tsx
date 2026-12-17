import { notFound } from "next/navigation"
import CreateListingForm from "@/components/dashboard/CreateListingForm"
import DeleteListingCard from "@/components/dashboard/DeleteListingCard"
import ProfilePhoneRequiredCard from "@/components/dashboard/ProfilePhoneRequiredCard"
import { deleteListingAction } from "@/app/dashboard/listings/actions"
import { requireAuthenticatedUser } from "@/lib/auth"
import { measurementsToInput } from "@/lib/listing-measurements"
import { isUuid } from "@/lib/listing-form"
import { isValidSellerPhone } from "@/lib/phone"
import type { ListingFormInitialData } from "@/types/marketplace"

export default async function DashboardEditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isUuid(id)) notFound()

  const { supabase, user } = await requireAuthenticatedUser(`/dashboard/listings/${id}/edit`)
  const { data: listing, error: listingError } = await supabase
    .from("listings")
    .select("id, seller_id, category_id, brand_id, size_id, title, slug, description, price, condition, sale_type, gender, color, material, city, measurements, status, published_at")
    .eq("id", id)
    .eq("seller_id", user.id)
    .maybeSingle()

  if (listingError) throw new Error("Owned listing could not be loaded.")
  if (!listing) notFound()

  const [categoriesResult, brandsResult, sizesResult, imagesResult, currentBrandResult, profileResult] = await Promise.all([
    supabase.from("categories").select("id, name, slug, is_active, sort_order").order("sort_order", { ascending: true }).order("id", { ascending: true }),
    supabase.from("brands").select("id, name").eq("is_active", true).order("name", { ascending: true }),
    supabase.from("sizes").select("id, label, group_name, sort_order").order("group_name", { ascending: true }).order("sort_order", { ascending: true }),
    supabase
      .from("listing_images")
      .select("id, image_url, sort_order, listing_id")
      .eq("listing_id", id)
      .order("sort_order", { ascending: true }),
    listing.brand_id
      ? supabase.from("brands").select("id, name").eq("id", listing.brand_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("profiles").select("store_phone").eq("id", user.id).maybeSingle(),
  ])

  if (
    categoriesResult.error ||
    brandsResult.error ||
    sizesResult.error ||
    imagesResult.error ||
    currentBrandResult.error ||
    profileResult.error
  ) {
    throw new Error("Listing editor data could not be loaded.")
  }

  const brands = [...(brandsResult.data ?? [])]
  if (currentBrandResult.data && !brands.some((brand) => brand.id === currentBrandResult.data?.id)) {
    brands.push(currentBrandResult.data)
  }

  const categories = (categoriesResult.data ?? []).filter(
    (category) => category.is_active || category.id === listing.category_id,
  )

  const initialData: ListingFormInitialData = {
    id: listing.id,
    slug: listing.slug,
    title: listing.title,
    description: listing.description,
    price: String(listing.price),
    category_id: listing.category_id,
    brand_id: listing.brand_id ?? "",
    size_id: listing.size_id ?? "",
    condition: listing.condition,
    sale_type: listing.sale_type,
    gender: listing.gender,
    color: listing.color ?? "",
    material: listing.material ?? "",
    city: listing.city ?? "",
    measurements: measurementsToInput(listing.measurements),
    status: listing.status,
    published_at: listing.published_at,
    images: (imagesResult.data ?? []).map((image) => ({ id: image.id, image_url: image.image_url, sort_order: image.sort_order })),
  }
  const sellerPhone = profileResult.data?.store_phone ?? ""

  return (
    <main className="min-h-screen bg-bg px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        {!isValidSellerPhone(sellerPhone) ? (
          <ProfilePhoneRequiredCard userId={user.id} />
        ) : (
          <>
            <style>{`section[aria-labelledby$="-contact-heading"] { display: none; }`}</style>
            <CreateListingForm
              mode="edit"
              categories={categories}
              brands={brands}
              sizes={sizesResult.data ?? []}
              initialData={initialData}
              initialSellerPhone={sellerPhone}
            />
          </>
        )}
        <DeleteListingCard listingId={listing.id} listingTitle={listing.title} action={deleteListingAction} />
      </div>
    </main>
  )
}
