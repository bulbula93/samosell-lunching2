"use server"

import { createHash } from "node:crypto"
import { COSMETICS_TYPE_VALUES, PERFUME_TYPE_VALUES } from "@/lib/catalog-taxonomy"
import { recordListingOutcome } from "@/lib/growth/server"
import { revalidatePath } from "next/cache"
import { invalidatePublicMarketplace } from "@/lib/public-marketplace-invalidation"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { enforceListingCreateLimit, enforceRateLimit } from "@/lib/rate-limit"
import { NON_STANDARD_BRAND_MESSAGE, looksLikeNonBrandText, standardBrandName } from "@/lib/popular-brands"
import { sizeGroupAllowedForListing } from "@/lib/marketplace-options"
import { notifyAdminNewListing } from "@/lib/admin-activity-email"
import type { ListingMeasurements } from "@/lib/listing-measurements"
import { findOwnDuplicateListing, type OwnDuplicate } from "@/lib/listing-duplicates"
import {
  detectListingImageMimeType,
  EDITABLE_LISTING_STATUSES,
  imageExtensionForMimeType,
  isListingImageMimeType,
  isUuid,
  type ListingFieldErrors,
  type ListingFormInput,
  type ListingImageMimeType,
  validateListingInput,
} from "@/lib/listing-form"
import {
  generateUniqueListingSlug,
  MAX_IMAGE_FILE_SIZE_BYTES,
  MAX_LISTING_IMAGES,
} from "@/lib/listings"

const LISTING_IMAGES_BUCKET = "listing-images"

type ListingMode = "create" | "edit"

export type ListingUploadRequest = {
  clientId: string
  mimeType: string
  size: number
}

export type ListingUploadPlan = {
  clientId: string
  path: string
  token: string
}

export type PrepareListingUploadsInput = {
  mode: ListingMode
  listingId?: string
  files: ListingUploadRequest[]
}

export type PrepareListingUploadsResult =
  | { ok: true; listingId: string; plans: ListingUploadPlan[] }
  | { ok: false; code: "unauthorized" | "not_found" | "invalid" | "server_error"; message: string }

export type ListingImageOrderItem =
  | { kind: "existing"; id: string }
  | { kind: "uploaded"; path: string }

export type SaveListingInput = {
  mode: ListingMode
  listingId: string
  form: ListingFormInput
  images: ListingImageOrderItem[]
  growthEditId?: string
  /** The seller saw the duplicate warning and says this is a separate item. */
  confirmDuplicate?: boolean
}

export type SaveListingResult =
  | { ok: true; listingId: string; slug: string; status: string; cleanupWarning: boolean }
  | {
      ok: false
      code: "unauthorized" | "not_found" | "invalid" | "rate_limited" | "server_error"
      message: string
      fieldErrors?: ListingFieldErrors
    }
  | {
      ok: false
      code: "duplicate"
      message: string
      duplicate: OwnDuplicate
    }

type OwnedListing = {
  id: string
  seller_id: string
  category_id: number
  brand_id: string | null
  size_id: string | null
  title: string
  slug: string
  description: string
  price: number | string
  condition: string
  sale_type: string
  gender: string
  color: string | null
  material: string | null
  city: string | null
  measurements?: ListingMeasurements | null
  status: string
  published_at: string | null
  cover_image_url: string | null
}

type ExistingImageRow = {
  id: string
  listing_id: string
  image_url: string
  sort_order: number
}

type SavedListingResult = Extract<SaveListingResult, { ok: true }>

// Stable across server instances and retries, including a lost image-insert response.
// The listing ID is included so a filename reused in another listing cannot collide.
function uploadedImageId(listingId: string, path: string) {
  const hash = createHash("sha1")
    .update(Buffer.from(listingId.replaceAll("-", ""), "hex"))
    .update(path).digest("hex")
  const variant = ((Number.parseInt(hash[16], 16) & 3) | 8).toString(16)
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-${variant}${hash.slice(17, 20)}-${hash.slice(20, 32)}`
}

/**
 * Server-side reason for a failed listing save, visible in runtime logs even when the
 * visitor declined analytics. Only the error class, Postgres/Storage code and a short
 * message are logged: never form values, file names or user identifiers.
 */
function logListingFailure(stage: string, error: unknown) {
  const raw = error && typeof error === "object" ? (error as { name?: unknown; code?: unknown; status?: unknown; statusCode?: unknown; message?: unknown }) : {}
  console.error("Listing save failed.", {
    stage,
    name: typeof raw.name === "string" ? raw.name.slice(0, 60) : typeof error,
    code: typeof raw.code === "string" || typeof raw.code === "number" ? String(raw.code).slice(0, 40) : undefined,
    status: ["number", "string"].includes(typeof (raw.status ?? raw.statusCode)) ? String(raw.status ?? raw.statusCode).slice(0, 8) : undefined,
    message: typeof raw.message === "string" ? raw.message.slice(0, 160) : undefined,
  })
}

function safeServerError(message: string) {
  if (message.includes("rate") || message.includes("ბევრი მოთხოვნა")) {
    return "ძალიან ბევრი მოთხოვნაა. ცოტა ხანში სცადე ხელახლა."
  }
  return "ოპერაცია ვერ შესრულდა. მონაცემები შენარჩუნებულია — სცადე ხელახლა."
}

function imageMimeFromPath(path: string): ListingImageMimeType | null {
  if (path.endsWith(".jpg")) return "image/jpeg"
  if (path.endsWith(".png")) return "image/png"
  if (path.endsWith(".webp")) return "image/webp"
  return null
}

function isServerOwnedImagePath(path: string, userId: string, listingId: string) {
  const escapedUserId = userId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const escapedListingId = listingId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return new RegExp(
    `^${escapedUserId}/${escapedListingId}/[0-9a-f-]{36}\\.(?:jpg|png|webp)$`,
    "i"
  ).test(path)
}

async function getAuthenticatedContext() {
  const supabase = await createClient()
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) return null
  return { supabase, user }
}

async function getOwnedListing(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  listingId: string
) {
  const { data, error } = await supabase
    .from("listings")
    .select(
      "id, seller_id, category_id, brand_id, size_id, title, slug, description, price, condition, sale_type, gender, color, material, city, measurements, status, published_at, cover_image_url"
    )
    .eq("id", listingId)
    .eq("seller_id", userId)
    .maybeSingle()

  if (error) throw error
  return (data as OwnedListing | null) ?? null
}

async function validateLookupValues(
  supabase: Awaited<ReturnType<typeof createClient>>,
  categoryId: number,
  brandId: string | null,
  sizeId: string | null,
  allowedInactiveBrandId?: string | null,
  allowedInactiveCategoryId?: number | null,
  gender?: string | null,
  allowedLegacySizeId?: string | null,
  material?: string | null,
  allowedLegacyMaterial?: string | null
) {
  const [categoryResult, brandResult, sizeResult] = await Promise.all([
    supabase.from("categories").select("id, slug, is_active").eq("id", categoryId).maybeSingle(),
    brandId
      ? supabase.from("brands").select("id, name, is_active").eq("id", brandId).maybeSingle()
      : Promise.resolve({ data: { id: null, is_active: true }, error: null }),
    sizeId
      ? supabase.from("sizes").select("id, group_name").eq("id", sizeId).maybeSingle()
      : Promise.resolve({ data: { id: null }, error: null }),
  ])

  if (categoryResult.error || brandResult.error || sizeResult.error) {
    throw categoryResult.error ?? brandResult.error ?? sizeResult.error
  }

  const fieldErrors: ListingFieldErrors = {}
  if (
    !categoryResult.data ||
    (categoryResult.data.is_active === false && categoryId !== allowedInactiveCategoryId)
  ) {
    fieldErrors.categoryId = "არჩეული კატეგორია აღარ არის ხელმისაწვდომი."
  }
  if (
    brandId &&
    (!brandResult.data ||
      (!brandResult.data.is_active && brandId !== allowedInactiveBrandId))
  ) {
    fieldErrors.brandId = "არჩეული ბრენდი აღარ არის ხელმისაწვდომი."
  } else if (
    brandId &&
    brandId !== allowedInactiveBrandId &&
    looksLikeNonBrandText(String((brandResult.data as { name?: string | null } | null)?.name ?? ""))
  ) {
    // Legacy rows like "BISENZIO SIZE: M / L" stay on old listings but are not offered for new ones.
    fieldErrors.brandId = NON_STANDARD_BRAND_MESSAGE
  }
  if (sizeId && !sizeResult.data) fieldErrors.sizeId = "არჩეული ზომა აღარ არის ხელმისაწვდომი."
  // The size must fit the category (shoe sizes for footwear, ml for perfume…).
  // An unchanged size on an existing listing is never rejected.
  if (
    sizeId &&
    sizeResult.data &&
    sizeId !== allowedLegacySizeId &&
    categoryResult.data &&
    !sizeGroupAllowedForListing(
      (sizeResult.data as { group_name?: string | null }).group_name,
      (categoryResult.data as { slug?: string | null }).slug,
      gender,
    )
  ) {
    fieldErrors.sizeId = "ეს ზომა არჩეულ კატეგორიას არ შეესაბამება."
  }
  // Perfumery: material holds the perfume concentration or the cosmetics type,
  // and the catalog pages filter on it, so only known values are accepted.
  const typedMaterial = String(material ?? "")
  if (
    (categoryResult.data as { slug?: string | null } | null)?.slug === "perfume" &&
    typedMaterial &&
    !PERFUME_TYPE_VALUES.has(typedMaterial) &&
    !COSMETICS_TYPE_VALUES.has(typedMaterial) &&
    typedMaterial !== allowedLegacyMaterial
  ) {
    fieldErrors.material = "აირჩიე ტიპი სიიდან."
  }
  return fieldErrors
}

function normalizeBrandName(value: string) {
  // "ზარა." and "ზარა" are the same brand: drop trailing dots/spaces.
  return value.trim().replace(/\s+/g, " ").replace(/[.\s]+$/, "")
}

/** Maps a Georgian spelling ("ნაიკი") to the canonical brand ("Nike") via the search brand aliases. */
async function canonicalBrandName(name: string) {
  const { data, error } = await createAdminClient()
    .from("search_query_aliases")
    .select("canonical_term")
    .eq("kind", "brand")
    .eq("is_active", true)
    .ilike("alias", name.replace(/[\\%_]/g, (char) => `\\${char}`))
    .limit(1)
    .maybeSingle()

  if (error) {
    console.warn("brand_alias_lookup_failed", error.message)
    return name
  }
  return normalizeBrandName(String(data?.canonical_term ?? "")) || name
}

function sameBrandName(a: unknown, b: string) {
  return normalizeBrandName(String(a ?? "")).toLocaleLowerCase("en-US") === b
}

function brandSlug(value: string) {
  const base = value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)

  return base || `brand-${crypto.randomUUID().slice(0, 8)}`
}

class NonStandardBrandError extends Error {
  constructor() {
    super("non_standard_brand")
  }
}

async function resolveBrandId(
  supabase: Awaited<ReturnType<typeof createClient>>,
  brandId: string | null,
  customBrand: string | null,
) {
  if (brandId) return brandId

  const typedName = normalizeBrandName(customBrand ?? "")
  if (!typedName) return null
  const name = await canonicalBrandName(typedName)

  const { data: existingRows, error: existingError } = await supabase
    .from("brands")
    .select("id, name, is_active")
    .limit(1000)

  if (existingError) throw existingError

  const normalized = name.toLocaleLowerCase("en-US")
  // Prefer an active row: merged duplicates stay in the table as inactive.
  const matches = (existingRows ?? []).filter(
    (row) => sameBrandName(row.name, normalized) && !looksLikeNonBrandText(String(row.name ?? "")),
  )
  const existing = matches.find((row) => row.is_active !== false) ?? matches[0]

  if (existing?.id) {
    if (existing.is_active === false) {
      throw new Error("არჩეული ბრენდი დროებით არააქტიურია.")
    }
    return String(existing.id)
  }

  // Only curated brand names may add a brand row. Free text used to create
  // rows such as "BISENZIO SIZE: M / L"; it is now rejected with a field error.
  const curatedName = standardBrandName(name)
  if (!curatedName) throw new NonStandardBrandError()

  await enforceRateLimit(supabase, "brand_create")

  const admin = createAdminClient()
  let slug = brandSlug(curatedName)
  let created = await admin
    .from("brands")
    .insert({ name: curatedName, slug, is_active: true })
    .select("id")
    .maybeSingle()

  if (created.error) {
    const { data: racedRows, error: racedError } = await admin
      .from("brands")
      .select("id, name, is_active")
      .limit(1000)

    if (racedError) throw created.error
    const raced = (racedRows ?? []).find((row) => sameBrandName(row.name, normalized) && row.is_active !== false)
    if (raced?.id && raced.is_active !== false) return String(raced.id)

    slug = `${brandSlug(curatedName)}-${crypto.randomUUID().slice(0, 6)}`
    created = await admin
      .from("brands")
      .insert({ name: curatedName, slug, is_active: true })
      .select("id")
      .maybeSingle()
  }

  if (created.error || !created.data?.id) {
    throw created.error ?? new Error("ბრენდის დამატება ვერ მოხერხდა.")
  }

  return String(created.data.id)
}


async function removeUploadedPaths(
  supabase: Awaited<ReturnType<typeof createClient>>,
  paths: string[]
) {
  if (paths.length === 0) return false
  try {
    const { error } = await supabase.storage.from(LISTING_IMAGES_BUCKET).remove(paths)
    if (!error) return false
  } catch { /* Treat a lost cleanup response as a warning, not a failed save. */ }
  console.error("Listing upload cleanup failed.", { fileCount: paths.length })
  return true
}

async function validateUploadedPaths(
  supabase: Awaited<ReturnType<typeof createClient>>,
  paths: string[],
  userId: string,
  listingId: string
) {
  for (const path of paths) {
    if (!isServerOwnedImagePath(path, userId, listingId)) {
      return "სურათის upload path არასწორია."
    }

    const expectedMime = imageMimeFromPath(path)
    if (!expectedMime) return "სურათის ფორმატი არასწორია."

    const { data, error } = await supabase.storage.from(LISTING_IMAGES_BUCKET).download(path)
    if (error || !data) return "ატვირთული სურათის შემოწმება ვერ მოხერხდა."
    if (data.size === 0 || data.size > MAX_IMAGE_FILE_SIZE_BYTES) {
      return "ატვირთული სურათის ზომა დაშვებულ ზღვარს სცდება."
    }

    const bytes = new Uint8Array(await data.arrayBuffer())
    const detectedMime = detectListingImageMimeType(bytes)
    if (!detectedMime || detectedMime !== expectedMime) {
      return "ატვირთული ფაილის რეალური ფორმატი დაშვებული არ არის."
    }
  }

  return null
}

function publicUrlForPath(
  supabase: Awaited<ReturnType<typeof createClient>>,
  path: string
) {
  return supabase.storage.from(LISTING_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl
}

async function readListingImages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  listingId: string
) {
  const { data, error } = await supabase.from("listing_images")
    .select("id, listing_id, image_url, sort_order")
    .eq("listing_id", listingId)
    .order("sort_order", { ascending: true })
  if (error) throw error
  return (data as ExistingImageRow[] | null) ?? []
}

function savedListingResult(listing: OwnedListing): SavedListingResult {
  return { ok: true, listingId: listing.id, slug: listing.slug, status: listing.status, cleanupWarning: false }
}

// The listings primary key chooses the winner across processes. Never overwrite
// that winner's fields, and never delete its files on a duplicate/ambiguous write.
async function recoverCreatedListing(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  listingId: string,
  uploadedPaths: string[]
): Promise<SavedListingResult | null> {
  const listing = await getOwnedListing(supabase, userId, listingId)
  if (!listing) return null

  let images = await readListingImages(supabase, listingId)
  const expectedUrls = uploadedPaths.map((path) => publicUrlForPath(supabase, path))
  const matchesAttempt = expectedUrls.length > 0 && listing.cover_image_url === expectedUrls[0]

  if (matchesAttempt && images.length === 0) {
    // A process may have stopped between the parent and image writes. Only resume
    // its own image set, with deterministic keys and insert-only conflict handling.
    const validationError = await validateUploadedPaths(supabase, uploadedPaths, userId, listingId)
    if (validationError) throw new Error(validationError)
    const { error } = await supabase.from("listing_images").upsert(
      uploadedPaths.map((path, sort_order) => ({
        id: uploadedImageId(listingId, path),
        listing_id: listingId,
        image_url: expectedUrls[sort_order],
        sort_order,
      })),
      { onConflict: "id", ignoreDuplicates: true }
    )
    if (error) throw error
    images = await readListingImages(supabase, listingId)
  }

  // An existing nonempty set may have been edited after publication. Replaying
  // create must never restore photos that the seller intentionally removed.
  if (!images.length || images[0].image_url !== listing.cover_image_url ||
      images.some((image, index) => image.sort_order !== index)) {
    throw new Error("Listing publication is not complete. Retry the same attempt.")
  }

  // Database rows alone do not prove the files survived an earlier cleanup.
  const prefix = publicUrlForPath(supabase, `${userId}/${listingId}/`)
  const storedPaths = images.map((image) => {
    if (!image.image_url.startsWith(prefix)) throw new Error("Listing image path is invalid.")
    return `${userId}/${listingId}/${image.image_url.slice(prefix.length)}`
  })
  const validationError = await validateUploadedPaths(supabase, storedPaths, userId, listingId)
  if (validationError) throw new Error(validationError)
  return savedListingResult(listing)
}

export async function prepareListingUploadsAction(
  input: PrepareListingUploadsInput
): Promise<PrepareListingUploadsResult> {
  const context = await getAuthenticatedContext()
  if (!context) {
    return { ok: false, code: "unauthorized", message: "სურათების ატვირთვამდე შედი ანგარიშში." }
  }

  const { supabase, user } = context
  const mode = input?.mode
  const files = Array.isArray(input?.files) ? input.files : []

  if (mode !== "create" && mode !== "edit") {
    return { ok: false, code: "invalid", message: "ფორმის რეჟიმი არასწორია." }
  }

  if (files.length > MAX_LISTING_IMAGES) {
    return { ok: false, code: "invalid", message: `მაქსიმუმ ${MAX_LISTING_IMAGES} სურათის ატვირთვაა შესაძლებელი.` }
  }

  if (mode === "create" && files.length === 0) {
    return { ok: false, code: "invalid", message: "განცხადებისთვის მინიმუმ ერთი ფოტო სავალდებულოა." }
  }

  for (const file of files) {
    if (
      typeof file.clientId !== "string" ||
      file.clientId.length > 80 ||
      !isListingImageMimeType(file.mimeType) ||
      !Number.isSafeInteger(file.size) ||
      file.size <= 0 ||
      file.size > MAX_IMAGE_FILE_SIZE_BYTES
    ) {
      return { ok: false, code: "invalid", message: "ერთ-ერთი სურათის ტიპი ან ზომა არასწორია." }
    }
  }

  const listingId = mode === "create"
    ? String(input.listingId ?? crypto.randomUUID())
    : String(input.listingId ?? "")
  if (!isUuid(listingId)) {
    return { ok: false, code: "invalid", message: "განცხადების იდენტიფიკატორი არასწორია." }
  }

  try {
    if (mode === "edit") {
      const listing = await getOwnedListing(supabase, user.id, listingId)
      if (!listing) {
        return { ok: false, code: "not_found", message: "განცხადება ვერ მოიძებნა ან მისი შეცვლის უფლება არ გაქვს." }
      }
    }

    if (files.length === 0) {
      return { ok: true, listingId, plans: [] }
    }

    await enforceRateLimit(supabase, "listing_upload")

    const plans: ListingUploadPlan[] = []
    for (const file of files) {
      const extension = imageExtensionForMimeType(file.mimeType as ListingImageMimeType)
      const path = `${user.id}/${listingId}/${crypto.randomUUID()}.${extension}`
      const { data, error } = await supabase.storage
        .from(LISTING_IMAGES_BUCKET)
        .createSignedUploadUrl(path)

      if (error || !data?.token) throw error ?? new Error("Signed upload token is missing.")
      plans.push({ clientId: file.clientId, path, token: data.token })
    }

    return { ok: true, listingId, plans }
  } catch (error) {
    const message = error instanceof Error ? error.message : ""
    logListingFailure("prepare_uploads", error)
    return { ok: false, code: "server_error", message: safeServerError(message) }
  }
}

export async function abortListingUploadsAction(listingId: string, paths: string[]) {
  const context = await getAuthenticatedContext()
  if (!context || !isUuid(listingId) || !Array.isArray(paths)) return

  const ownedPaths = [...new Set(paths)].filter((path) =>
    typeof path === "string" && isServerOwnedImagePath(path, context.user.id, listingId)
  )
  if (!ownedPaths.length) return
  try {
    const listing = await getOwnedListing(context.supabase, context.user.id, listingId)
    if (listing) return { protected: true, cleanupDeferred: false }
  } catch {
    // A failed lookup must never turn into permission to delete.
  }
  // Even a successful "not found" read cannot exclude an in-flight INSERT.
  // Keep orphan candidates for reconciliation rather than racing publication.
  // Immediate deletion needs a durable cancellation protocol shared with save.
  return { protected: false, cleanupDeferred: true }
}

function duplicateListingMessage(duplicate: OwnDuplicate) {
  const place = duplicate.status === "draft" ? "დრაფტებში" : "განცხადებებში"
  return `ეს ნივთი უკვე გაქვს ${place}: „${duplicate.title}“ იგივე ფასითა და ზომით. ` +
    "ჯობს, ძველი განცხადება შეცვალო. თუ ეს სხვა ერთეულია, აირჩიე „მაინც დამატება“."
}

export async function saveListingAction(input: SaveListingInput): Promise<SaveListingResult> {
  const context = await getAuthenticatedContext()
  if (!context) {
    return { ok: false, code: "unauthorized", message: "განცხადების შესანახად შედი ანგარიშში." }
  }

  const { supabase, user } = context
  if ((input?.mode !== "create" && input?.mode !== "edit") || !isUuid(input?.listingId ?? "")) {
    return { ok: false, code: "invalid", message: "მოთხოვნის მონაცემები არასწორია." }
  }

  // Edit: an old listing may keep its non-standard colour/city unchanged.
  let ownedForValidation: OwnedListing | null = null
  if (input.mode === "edit") {
    try {
      ownedForValidation = await getOwnedListing(supabase, user.id, input.listingId)
    } catch {
      return { ok: false, code: "server_error", message: "განცხადების ჩატვირთვა ვერ მოხერხდა. სცადე თავიდან." }
    }
    if (!ownedForValidation) {
      return { ok: false, code: "not_found", message: "განცხადება ვერ მოიძებნა ან მისი შეცვლის უფლება არ გაქვს." }
    }
  }

  const validation = validateListingInput(input.form, {
    color: ownedForValidation?.color,
    city: ownedForValidation?.city,
  })
  if (!validation.ok) {
    return {
      ok: false,
      code: "invalid",
      message: "შეამოწმე მონიშნული ველები.",
      fieldErrors: validation.fieldErrors,
    }
  }

  const imageOrder = Array.isArray(input.images) ? input.images : []
  if (imageOrder.length > MAX_LISTING_IMAGES) {
    return {
      ok: false,
      code: "invalid",
      message: `მაქსიმუმ ${MAX_LISTING_IMAGES} სურათის დამატებაა შესაძლებელი.`,
      fieldErrors: { images: `დატოვე მაქსიმუმ ${MAX_LISTING_IMAGES} სურათი.` },
    }
  }

  const existingIds = imageOrder
    .filter((item): item is Extract<ListingImageOrderItem, { kind: "existing" }> => item?.kind === "existing")
    .map((item) => item.id)
  const uploadedPaths = imageOrder
    .filter((item): item is Extract<ListingImageOrderItem, { kind: "uploaded" }> => item?.kind === "uploaded")
    .map((item) => item.path)

  if (
    imageOrder.some(
      (item) =>
        !item ||
        (item.kind !== "existing" && item.kind !== "uploaded") ||
        (item.kind === "existing" && typeof item.id !== "string") ||
        (item.kind === "uploaded" && typeof item.path !== "string")
    ) ||
    new Set(existingIds).size !== existingIds.length ||
    new Set(uploadedPaths).size !== uploadedPaths.length ||
    existingIds.some((id) => !isUuid(id)) ||
    uploadedPaths.some((path) => !isServerOwnedImagePath(path, user.id, input.listingId))
  ) {
    return { ok: false, code: "invalid", message: "სურათების თანმიმდევრობა არასწორია." }
  }

  if (input.mode === "create" && imageOrder.length === 0) {
    return {
      ok: false,
      code: "invalid",
      message: "განცხადებისთვის მინიმუმ ერთი ფოტო სავალდებულოა.",
      fieldErrors: { images: "დაამატე მინიმუმ ერთი ფოტო." },
    }
  }
  if (input.mode === "create" && existingIds.length > 0) {
    return { ok: false, code: "invalid", message: "ახალ განცხადებას ძველი სურათები ვერ მიებმება." }
  }

  let ownedListing: OwnedListing | null = null
  let originalImages: ExistingImageRow[] = []
  let generatedImageIds: string[] = []
  let committedResult: SavedListingResult | null = null

  try {
    if (input.mode === "edit") {
      ownedListing = ownedForValidation
      if (!ownedListing) {
        return { ok: false, code: "not_found", message: "განცხადება ვერ მოიძებნა ან მისი შეცვლის უფლება არ გაქვს." }
      }
    } else {
      const recovered = await recoverCreatedListing(supabase, user.id, input.listingId, uploadedPaths)
      if (recovered) return recovered
      await enforceListingCreateLimit(supabase, user.id)
    }

    let resolvedBrandId: string | null
    try {
      resolvedBrandId = await resolveBrandId(
        supabase,
        validation.data.brandId,
        validation.data.customBrand,
      )
    } catch (error) {
      if (!(error instanceof NonStandardBrandError)) throw error
      return {
        ok: false,
        code: "invalid",
        message: "შეამოწმე არჩეული პარამეტრები.",
        fieldErrors: { customBrand: NON_STANDARD_BRAND_MESSAGE },
      }
    }

    const lookupErrors = await validateLookupValues(
      supabase,
      validation.data.categoryId,
      resolvedBrandId,
      validation.data.sizeId,
      ownedListing?.brand_id,
      ownedListing?.category_id,
      validation.data.gender,
      ownedListing?.size_id,
      validation.data.material,
      ownedListing?.material
    )
    if (Object.keys(lookupErrors).length > 0) {
      return {
        ok: false,
        code: "invalid",
        message: "შეამოწმე არჩეული პარამეტრები.",
        fieldErrors: lookupErrors,
      }
    }

    if (input.mode === "create" && input.confirmDuplicate !== true) {
      const duplicate = await findOwnDuplicateListing(supabase, {
        sellerId: user.id,
        excludeListingId: input.listingId,
        title: validation.data.title,
        price: validation.data.price,
        sizeId: validation.data.sizeId || null,
        categoryId: validation.data.categoryId,
      })
      if (duplicate) {
        return {
          ok: false,
          code: "duplicate",
          message: duplicateListingMessage(duplicate),
          duplicate,
        }
      }
    }

    if (input.mode === "edit") {
      const { data, error } = await supabase
        .from("listing_images")
        .select("id, listing_id, image_url, sort_order")
        .eq("listing_id", input.listingId)
        .order("sort_order", { ascending: true })
      if (error) throw error
      originalImages = (data as ExistingImageRow[] | null) ?? []

      const ownedImageIds = new Set(originalImages.map((image) => image.id))
      if (existingIds.some((id) => !ownedImageIds.has(id))) {
        return { ok: false, code: "not_found", message: "ერთ-ერთი არსებული სურათი ვერ მოიძებნა." }
      }

      if (imageOrder.length === 0) {
        return {
          ok: false,
          code: "invalid",
          message: "განცხადებისთვის მინიმუმ ერთი ფოტო სავალდებულოა.",
          fieldErrors: { images: "დატოვე ან დაამატე მინიმუმ ერთი ფოტო." },
        }
      }
    }

    const uploadValidationError = await validateUploadedPaths(
      supabase,
      uploadedPaths,
      user.id,
      input.listingId
    )
    if (uploadValidationError) {
      return {
        ok: false,
        code: "invalid",
        message: uploadValidationError,
        fieldErrors: { images: uploadValidationError },
      }
    }

    const data = validation.data
    const { data: updatedProfile, error: phoneUpdateError } = await supabase
      .from("profiles")
      .update({ store_phone: data.sellerPhone })
      .eq("id", user.id)
      .select("id")
      .maybeSingle()
    if (phoneUpdateError || !updatedProfile) {
      throw phoneUpdateError ?? new Error("Seller profile is missing.")
    }

    const slug = input.mode === "edit"
      ? ownedListing!.slug
      : await generateUniqueListingSlug(supabase, data.title, input.listingId)
    const requestedStatus = data.publishNow ? "active" : "draft"
    const status =
      ownedListing && !EDITABLE_LISTING_STATUSES.includes(ownedListing.status as "draft" | "active")
        ? ownedListing.status
        : requestedStatus
    const publishedAt =
      status === "active"
        ? ownedListing?.published_at ?? new Date().toISOString()
        : status === "draft"
          ? null
          : ownedListing?.published_at ?? null

    const existingById = new Map(originalImages.map((image) => [image.id, image]))
    generatedImageIds = uploadedPaths.map((path) => uploadedImageId(input.listingId, path))
    let uploadedIndex = 0
    const nextImageRows = imageOrder.map((item, sortOrder) => {
      if (item.kind === "existing") {
        const existing = existingById.get(item.id)
        if (!existing) throw new Error("Existing listing image is missing.")
        return { ...existing, sort_order: sortOrder }
      }

      const id = generatedImageIds[uploadedIndex]
      uploadedIndex += 1
      return {
        id,
        listing_id: input.listingId,
        image_url: publicUrlForPath(supabase, item.path),
        sort_order: sortOrder,
      }
    })

    const coverImageUrl = nextImageRows[0]?.image_url ?? null
    const listingPayload = {
      category_id: data.categoryId,
      brand_id: resolvedBrandId,
      size_id: data.sizeId,
      title: data.title,
      slug,
      description: data.description,
      price: data.price,
      currency: "GEL",
      condition: data.condition,
      sale_type: data.saleType,
      gender: data.gender,
      color: data.color,
      material: data.material,
      city: data.city,
      measurements: data.measurements,
      status,
      published_at: publishedAt,
      cover_image_url: coverImageUrl,
    }

    if (input.mode === "create") {
      const { error } = await supabase.from("listings").insert({
        id: input.listingId,
        seller_id: user.id,
        ...listingPayload,
      })
      if (error) throw error

      if (nextImageRows.length > 0) {
        const { error: imagesError } = await supabase.from("listing_images")
          .upsert(nextImageRows, { onConflict: "id", ignoreDuplicates: true })
        if (imagesError) throw imagesError
      }
    } else {
      const { data: updated, error } = await supabase
        .from("listings")
        .update(listingPayload)
        .eq("id", input.listingId)
        .eq("seller_id", user.id)
        .select("id")
        .maybeSingle()
      if (error) throw error
      if (!updated) {
        return { ok: false, code: "not_found", message: "განცხადება ვერ მოიძებნა ან მისი შეცვლის უფლება არ გაქვს." }
      }

      if (nextImageRows.length > 0) {
        const { error: upsertError } = await supabase
          .from("listing_images")
          .upsert(nextImageRows, { onConflict: "id" })
        if (upsertError) throw upsertError
      }

      const nextIds = new Set(nextImageRows.map((image) => image.id))
      const removedIds = originalImages.filter((image) => !nextIds.has(image.id)).map((image) => image.id)
      if (removedIds.length > 0) {
        const { error: deleteError } = await supabase
          .from("listing_images")
          .delete()
          .eq("listing_id", input.listingId)
          .in("id", removedIds)
        if (deleteError) throw deleteError
      }
    }

    committedResult = { ok: true, listingId: input.listingId, slug, status, cleanupWarning: false }

    const removedStoragePaths =
      input.mode === "edit"
        ? originalImages
            .filter((image) => !existingIds.includes(image.id))
            .map((image) => {
              const marker = `/storage/v1/object/public/${LISTING_IMAGES_BUCKET}/`
              const markerIndex = image.image_url.indexOf(marker)
              return markerIndex === -1
                ? null
                : decodeURIComponent(image.image_url.slice(markerIndex + marker.length))
            })
            .filter(
              (path): path is string =>
                Boolean(path) && isServerOwnedImagePath(path!, user.id, input.listingId)
            )
        : []
    const cleanupWarning = await removeUploadedPaths(supabase, removedStoragePaths)
    committedResult.cleanupWarning = cleanupWarning

    const firstPublication =
      status === "active" &&
      (input.mode === "create" || !ownedListing?.published_at)

    if (firstPublication) {
      await notifyAdminNewListing({
        listingId: input.listingId,
        slug,
        title: data.title,
        price: data.price,
        currency: "GEL",
        sellerId: user.id,
        sellerEmail: user.email,
      })
    }

    invalidatePublicMarketplace()
    revalidatePath("/")
    revalidatePath("/catalog")
    revalidatePath("/dashboard")
    revalidatePath("/dashboard/listings")
    if (ownedListing?.slug && ownedListing.slug !== slug) revalidatePath(`/listing/${ownedListing.slug}`)
    revalidatePath(`/listing/${slug}`)

    if (firstPublication) await recordListingOutcome("listing_published", user.id, input.listingId)
    if (input.mode === "edit") await recordListingOutcome("listing_edit_completed", user.id, input.listingId, isUuid(input.growthEditId ?? "") ? input.growthEditId : undefined)
    return { ok: true, listingId: input.listingId, slug, status, cleanupWarning }
  } catch (error) {
    if (committedResult) {
      console.error("Listing saved; a post-save operation failed.", { listingId: input.listingId })
      return committedResult
    }
    if (input.mode === "create") {
      try {
        const recovered = await recoverCreatedListing(supabase, user.id, input.listingId, uploadedPaths)
        if (recovered) return recovered
      } catch {
        // Preserve the parent and uploads for the same attempt to resume safely.
      }
    } else if (ownedListing) {
      const originalPayload = {
        category_id: ownedListing.category_id,
        brand_id: ownedListing.brand_id,
        size_id: ownedListing.size_id,
        title: ownedListing.title,
        slug: ownedListing.slug,
        description: ownedListing.description,
        price: ownedListing.price,
        condition: ownedListing.condition,
        sale_type: ownedListing.sale_type,
        gender: ownedListing.gender,
        color: ownedListing.color,
        material: ownedListing.material,
        city: ownedListing.city,
        measurements: ownedListing.measurements ?? null,
        status: ownedListing.status,
        published_at: ownedListing.published_at,
        cover_image_url: ownedListing.cover_image_url,
      }
      const { error: listingRollbackError } = await supabase
        .from("listings")
        .update(originalPayload)
        .eq("id", input.listingId)
        .eq("seller_id", user.id)

      if (generatedImageIds.length > 0) {
        await supabase
          .from("listing_images")
          .delete()
          .eq("listing_id", input.listingId)
          .in("id", generatedImageIds)
      }
      if (originalImages.length > 0) {
        await supabase.from("listing_images").upsert(originalImages, { onConflict: "id" })
      }
      if (listingRollbackError) {
        console.error("Listing edit rollback failed.", { listingId: input.listingId })
      }
    }

    const message = error instanceof Error ? error.message : ""
    logListingFailure(input.mode === "create" ? "save_create" : "save_edit", error)
    return {
      ok: false,
      code: message.includes("ბევრი მოთხოვნა") ? "rate_limited" : "server_error",
      message: safeServerError(message),
    }
  }
}
