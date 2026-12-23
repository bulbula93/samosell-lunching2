import { isValidSellerPhone, normalizeSellerPhone } from "@/lib/phone"
import { parseMeasurementInput, type ListingMeasurements, type MeasurementInput } from "@/lib/listing-measurements"
import { GEORGIA_CITIES, LISTING_COLORS, isAllowedListingAttribute, standardAttributeValue } from "@/lib/marketplace-options"

export const OTHER_BRAND_LABEL = "სხვა"

export const LISTING_TEXT_LIMITS = {
  titleMin: 3,
  titleMax: 120,
  /** New titles need brand/colour/item/size-like detail, e.g. "ზარას შავი ჯინსი, M ზომა". */
  titleMinWords: 3,
  descriptionMin: 10,
  descriptionMax: 3_000,
  colorMax: 60,
  materialMax: 100,
  cityMax: 80,
  brandMax: 80,
} as const

export const LISTING_PRICE_LIMITS = {
  min: "0.01",
  max: "99999999.99",
} as const

export const LISTING_CONDITIONS = ["new", "like_new", "good", "fair"] as const
export const LISTING_SALE_TYPES = ["sell", "exchange", "gift"] as const
export const LISTING_GENDERS = ["women", "men", "unisex", "kids"] as const
export const EDITABLE_LISTING_STATUSES = ["draft", "active"] as const

export const LISTING_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const
export const LISTING_IMAGE_ACCEPT = LISTING_IMAGE_MIME_TYPES.join(",")

export type ListingCondition = (typeof LISTING_CONDITIONS)[number]
export type ListingSaleType = (typeof LISTING_SALE_TYPES)[number]
export type ListingGender = (typeof LISTING_GENDERS)[number]
export type EditableListingStatus = (typeof EDITABLE_LISTING_STATUSES)[number]
export type ListingImageMimeType = (typeof LISTING_IMAGE_MIME_TYPES)[number]

export type ListingFormInput = {
  title: string
  description: string
  price: string
  categoryId: string | number
  brandId: string
  customBrand?: string
  sizeId: string
  condition: string
  saleType: string
  gender: string
  color: string
  material: string
  city: string
  measurements?: MeasurementInput
  sellerPhone: string
  publishNow: boolean
}

export type ListingFieldName = keyof ListingFormInput | "images"
export type ListingFieldErrors = Partial<Record<ListingFieldName, string>>

export type ValidatedListingInput = {
  title: string
  description: string
  price: string
  categoryId: number
  brandId: string | null
  customBrand: string | null
  sizeId: string | null
  condition: ListingCondition
  saleType: ListingSaleType
  gender: ListingGender
  color: string | null
  material: string | null
  city: string | null
  measurements: ListingMeasurements | null
  sellerPhone: string
  publishNow: boolean
}

export type ListingValidationResult =
  | { ok: true; data: ValidatedListingInput }
  | { ok: false; fieldErrors: ListingFieldErrors }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PRICE_PATTERN = /^\d{1,8}(?:[.,]\d{1,2})?$/

function textLength(value: string) {
  return Array.from(value).length
}

function normalizeOptionalText(value: string) {
  const normalized = value.trim()
  return normalized || null
}

function isOneOf<T extends readonly string[]>(value: string, allowed: T): value is T[number] {
  return allowed.includes(value)
}

function normalizePrice(value: string) {
  const normalized = value.trim().replace(",", ".")
  if (!PRICE_PATTERN.test(normalized)) return null

  const [whole, fraction = ""] = normalized.split(".")
  const canonical = `${String(Number(whole))}${fraction ? `.${fraction.padEnd(2, "0")}` : ".00"}`
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0") || "0")
  const maxCents = 9_999_999_999

  if (!Number.isSafeInteger(cents) || cents < 1 || cents > maxCents) return null
  return canonical
}

/** Example shown in the title field of the create and edit forms. */
export const LISTING_TITLE_PLACEHOLDER = "მაგ: ზარას შავი ჯინსი, M ზომა"

export const LISTING_TITLE_WORDS_ERROR =
  `სათაური ძალიან მოკლეა. დაწერე მინიმუმ ${LISTING_TEXT_LIMITS.titleMinWords} სიტყვა: ბრენდი, ფერი, ნივთი ან ზომა, მაგ: „ზარას შავი ჯინსი, M ზომა“.`

/**
 * Counts words in a listing title. Words are split on spaces and simple
 * separators (, ; / |); a token counts only if it holds a letter or a digit,
 * so "-" or "," alone are not words. "Zara-ს" is one word.
 */
export function countListingTitleWords(value: string) {
  return value
    .trim()
    .split(/[\s,;/|]+/u)
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length
}

/** Hint under the title field: what to write, plus live word and character counts. */
export function listingTitleHelper(value: string) {
  const words = countListingTitleWords(value)
  const chars = textLength(value)
  return `ბრენდი, ფერი, ნივთი და ზომა · ${words} სიტყვა (მინ. ${LISTING_TEXT_LIMITS.titleMinWords}) · ${chars}/${LISTING_TEXT_LIMITS.titleMax} სიმბოლო`
}

/** Values the listing already has; they may be kept unchanged even if they are not standard. */
export type ExistingListingAttributes = {
  color?: string | null
  city?: string | null
  /** An old listing may keep its short title as long as it is not changed. */
  title?: string | null
}

export function validateListingInput(
  input: ListingFormInput,
  existing: ExistingListingAttributes = {},
): ListingValidationResult {
  const fieldErrors: ListingFieldErrors = {}
  const title = input.title.trim()
  const description = input.description.trim()
  const titleLength = textLength(title)
  const descriptionLength = textLength(description)
  const price = input.saleType === "gift" ? "0.00" : normalizePrice(input.price)
  const categoryId = typeof input.categoryId === "number" ? input.categoryId : Number(input.categoryId)

  if (titleLength < LISTING_TEXT_LIMITS.titleMin || titleLength > LISTING_TEXT_LIMITS.titleMax) {
    fieldErrors.title = `სათაური უნდა შეიცავდეს ${LISTING_TEXT_LIMITS.titleMin}–${LISTING_TEXT_LIMITS.titleMax} სიმბოლოს.`
  } else if (
    countListingTitleWords(title) < LISTING_TEXT_LIMITS.titleMinWords &&
    title !== (existing.title ?? "").trim()
  ) {
    fieldErrors.title = LISTING_TITLE_WORDS_ERROR
  }

  if (
    descriptionLength < LISTING_TEXT_LIMITS.descriptionMin ||
    descriptionLength > LISTING_TEXT_LIMITS.descriptionMax
  ) {
    fieldErrors.description = `აღწერა უნდა შეიცავდეს ${LISTING_TEXT_LIMITS.descriptionMin}–${LISTING_TEXT_LIMITS.descriptionMax} სიმბოლოს.`
  }

  if (input.saleType !== "gift" && !price) {
    fieldErrors.price = "შეიყვანე ფასი 0.01 ₾-დან 99 999 999.99 ₾-მდე, მაქსიმუმ ორი ათწილადი ნიშნით."
  }

  if (!Number.isSafeInteger(categoryId) || categoryId <= 0) {
    fieldErrors.categoryId = "აირჩიე მოქმედი კატეგორია."
  }

  if (input.brandId && !UUID_PATTERN.test(input.brandId)) {
    fieldErrors.brandId = "არჩეული ბრენდი არასწორია."
  }

  const brandText = normalizeOptionalText(input.customBrand ?? "")
  const customBrand = brandText === OTHER_BRAND_LABEL ? null : brandText
  if (customBrand && textLength(customBrand) > LISTING_TEXT_LIMITS.brandMax) {
    fieldErrors.customBrand = `ბრენდის სახელი არ უნდა აღემატებოდეს ${LISTING_TEXT_LIMITS.brandMax} სიმბოლოს.`
  }
  if (input.brandId && customBrand) {
    fieldErrors.customBrand = "აირჩიე არსებული ბრენდი ან დატოვე მხოლოდ ხელით ჩაწერილი სახელი."
  }

  if (input.sizeId && !UUID_PATTERN.test(input.sizeId)) {
    fieldErrors.sizeId = "არჩეული ზომა არასწორია."
  }

  if (!isOneOf(input.condition, LISTING_CONDITIONS)) {
    fieldErrors.condition = "აირჩიე ნივთის მოქმედი მდგომარეობა."
  }

  if (!isOneOf(input.saleType, LISTING_SALE_TYPES)) {
    fieldErrors.saleType = "აირჩიე გაყიდვის მოქმედი ტიპი."
  }

  if (!isOneOf(input.gender, LISTING_GENDERS)) {
    fieldErrors.gender = "აირჩიე ვისთვისაა განკუთვნილი ნივთი."
  }

  const rawColor = normalizeOptionalText(input.color)
  const material = normalizeOptionalText(input.material)
  const rawCity = normalizeOptionalText(input.city)
  // Standard spelling for list values; an unchanged legacy value is kept as stored.
  const color = rawColor ? standardAttributeValue(LISTING_COLORS, rawColor) ?? rawColor : null
  const city = rawCity ? standardAttributeValue(GEORGIA_CITIES, rawCity) ?? rawCity : null

  if (!isAllowedListingAttribute(LISTING_COLORS, color, existing.color)) {
    fieldErrors.color = "აირჩიე ფერი სიიდან."
  }

  if (!isAllowedListingAttribute(GEORGIA_CITIES, city, existing.city)) {
    fieldErrors.city = "აირჩიე ქალაქი სიიდან."
  }
  const { measurements, error: measurementError } = parseMeasurementInput(input.measurements)
  if (measurementError) fieldErrors.measurements = measurementError
  const sellerPhone = normalizeSellerPhone(input.sellerPhone)

  if (!fieldErrors.color && color && textLength(color) > LISTING_TEXT_LIMITS.colorMax) {
    fieldErrors.color = `ფერი არ უნდა აღემატებოდეს ${LISTING_TEXT_LIMITS.colorMax} სიმბოლოს.`
  }

  if (material && textLength(material) > LISTING_TEXT_LIMITS.materialMax) {
    fieldErrors.material = `მასალა არ უნდა აღემატებოდეს ${LISTING_TEXT_LIMITS.materialMax} სიმბოლოს.`
  }

  if (!fieldErrors.city && city && textLength(city) > LISTING_TEXT_LIMITS.cityMax) {
    fieldErrors.city = `ქალაქი არ უნდა აღემატებოდეს ${LISTING_TEXT_LIMITS.cityMax} სიმბოლოს.`
  }

  if (!isValidSellerPhone(sellerPhone)) {
    fieldErrors.sellerPhone = "შეიყვანე მოქმედი ტელეფონის ნომერი 7–15 ციფრით."
  }

  if (Object.keys(fieldErrors).length > 0 || !price) {
    return { ok: false, fieldErrors }
  }

  return {
    ok: true,
    data: {
      title,
      description,
      price,
      categoryId,
      brandId: input.brandId || null,
      customBrand,
      sizeId: input.sizeId || null,
      condition: input.condition as ListingCondition,
      saleType: input.saleType as ListingSaleType,
      gender: input.gender as ListingGender,
      color,
      material,
      city,
      measurements,
      sellerPhone,
      publishNow: input.publishNow,
    },
  }
}

export function isUuid(value: string) {
  return UUID_PATTERN.test(value)
}

export function isListingImageMimeType(value: string): value is ListingImageMimeType {
  return isOneOf(value, LISTING_IMAGE_MIME_TYPES)
}

export function imageExtensionForMimeType(value: ListingImageMimeType) {
  if (value === "image/png") return "png"
  if (value === "image/webp") return "webp"
  return "jpg"
}

export function detectListingImageMimeType(bytes: Uint8Array): ListingImageMimeType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg"
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png"
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp"
  }

  return null
}
