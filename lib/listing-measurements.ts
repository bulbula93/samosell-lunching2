import { recommendedListingSizeType } from "@/lib/marketplace-options"

export const MEASUREMENT_FIELDS = [
  { key: "chest", label: "მკერდი", helper: "იღლიიდან იღლიამდე" },
  { key: "waist", label: "წელი", helper: "ერთი კიდიდან მეორემდე" },
  { key: "hips", label: "თეძო", helper: "ყველაზე განიერ ადგილას" },
  { key: "length", label: "სიგრძე", helper: "ზემოდან ბოლომდე" },
  { key: "sleeve", label: "სახელო", helper: "მხრიდან ბოლომდე" },
  { key: "inseam", label: "შიდა ნაკერი", helper: "შარვლის ფეხის შიდა სიგრძე" },
  { key: "insole", label: "სარჩულის სიგრძე", helper: "ფეხსაცმლის შიგნით" },
] as const

export type MeasurementKey = (typeof MEASUREMENT_FIELDS)[number]["key"]
export type ListingMeasurements = Partial<Record<MeasurementKey, number>>
/** Form values are kept as typed until validation. */
export type MeasurementInput = Partial<Record<MeasurementKey, string>>

/** Which measurements make sense for the category; empty when none do (bags, perfume…). */
export function measurementFieldsFor(categorySlug?: string | null, gender?: string | null) {
  if (!categorySlug) return []
  const type = recommendedListingSizeType(categorySlug, gender)
  if (type === "universal" || type === "perfume") return []
  const shoes = type === "shoes" || type === "kids_shoes"
  return MEASUREMENT_FIELDS.filter((field) => (field.key === "insole") === shoes)
}

/** Drops values typed for a category that was changed afterwards. */
export function relevantMeasurements(value: MeasurementInput, categorySlug?: string | null, gender?: string | null): MeasurementInput {
  const result: MeasurementInput = {}
  for (const { key } of measurementFieldsFor(categorySlug, gender)) if (value[key]?.trim()) result[key] = value[key]
  return result
}

/** `measurements` is null when nothing was entered; `error` is set for an unusable value. */
export function parseMeasurementInput(input: unknown): { measurements: ListingMeasurements | null; error?: string } {
  if (input === undefined || input === null) return { measurements: null }
  if (typeof input !== "object" || Array.isArray(input)) return { measurements: null, error: "გაზომვების მონაცემები არასწორია." }
  const measurements: ListingMeasurements = {}
  for (const { key, label } of MEASUREMENT_FIELDS) {
    const text = String((input as Record<string, unknown>)[key] ?? "").trim().replace(",", ".")
    if (!text) continue
    const value = Number(text)
    if (!/^\d{1,3}(\.\d)?$/.test(text) || value < 1 || value > 300) {
      return { measurements: null, error: `${label}: შეიყვანე სანტიმეტრები, 1-დან 300-მდე.` }
    }
    measurements[key] = value
  }
  return { measurements: Object.keys(measurements).length > 0 ? measurements : null }
}

/** Display rows in a fixed order; ignores anything unexpected in stored data. */
export function measurementRows(value: unknown) {
  if (!value || typeof value !== "object") return []
  return MEASUREMENT_FIELDS.flatMap(({ key, label }) => {
    const number = Number((value as Record<string, unknown>)[key])
    return Number.isFinite(number) && number > 0 ? [{ key, label, value: `${String(number).replace(".", ",")} სმ` }] : []
  })
}

export function measurementsToInput(value: unknown): MeasurementInput {
  const result: MeasurementInput = {}
  if (!value || typeof value !== "object") return result
  for (const { key } of MEASUREMENT_FIELDS) {
    const number = (value as Record<string, unknown>)[key]
    if (typeof number === "number") result[key] = String(number)
  }
  return result
}
