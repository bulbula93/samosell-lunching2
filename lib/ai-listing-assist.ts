// AI photo-to-listing assist.
//
// Server-only helpers that turn one listing photo into suggested form values
// (Georgian title/description, category, gender, condition, brand, colour,
// material). The model output is never trusted: every field is validated
// against the same enums and length limits the listing form uses, and
// anything invalid is dropped. The seller always reviews before publishing.
//
// Provider: Google Gemini (free tier available). Disabled unless
// GEMINI_API_KEY is set, so deploying this code changes nothing until the
// key is added in Vercel.

import { LISTING_CONDITIONS, LISTING_GENDERS, LISTING_TEXT_LIMITS } from "@/lib/listing-form"

export const AI_ASSIST_CATEGORY_SLUGS = [
  "women",
  "men",
  "kids",
  "footwear",
  "bags",
  "vintage",
  "accessories",
  "perfume",
] as const

export const AI_ASSIST_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const
/** Base64 image payload cap (decoded bytes). The client downsizes to ~1024px first. */
export const AI_ASSIST_MAX_IMAGE_BYTES = 2 * 1024 * 1024
/** Request body cap: base64 inflates ~4/3, plus JSON overhead. */
export const AI_ASSIST_MAX_BODY_BYTES = Math.ceil(AI_ASSIST_MAX_IMAGE_BYTES * 1.4) + 1024
export const AI_ASSIST_TIMEOUT_MS = 20_000
export const AI_ASSIST_DEFAULT_MODEL = "gemini-3.5-flash-lite"

export type AiAssistCategorySlug = (typeof AI_ASSIST_CATEGORY_SLUGS)[number]
export type AiAssistImageMimeType = (typeof AI_ASSIST_IMAGE_MIME_TYPES)[number]

export type AiListingSuggestion = {
  title?: string
  description?: string
  categorySlug?: AiAssistCategorySlug
  gender?: (typeof LISTING_GENDERS)[number]
  condition?: (typeof LISTING_CONDITIONS)[number]
  brandName?: string
  color?: string
  material?: string
}

export function isAiAssistConfigured(env: Record<string, string | undefined> = process.env) {
  return Boolean(env.GEMINI_API_KEY?.trim())
}

function oneOf<T extends readonly string[]>(value: unknown, allowed: T): T[number] | undefined {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T[number]) : undefined
}

function cleanText(value: unknown, max: number, min = 1): string | undefined {
  if (typeof value !== "string") return undefined
  // Drop control characters and collapse whitespace runs (keep newlines in descriptions).
  const cleaned = value
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  const length = Array.from(cleaned).length
  if (length < min || length > max) return undefined
  return cleaned
}

const UNKNOWN_VALUES = new Set(["", "unknown", "n/a", "none", "null", "უცნობია", "არ ჩანს"])

function cleanOptionalAttribute(value: unknown, max: number) {
  const text = cleanText(value, max)
  if (!text || UNKNOWN_VALUES.has(text.toLowerCase())) return undefined
  return text
}

/** Validates raw model JSON. Returns only fields that pass the listing form's own rules. */
export function sanitizeAiSuggestion(raw: unknown): AiListingSuggestion {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const input = raw as Record<string, unknown>
  const suggestion: AiListingSuggestion = {}

  const title = cleanText(input.title, LISTING_TEXT_LIMITS.titleMax, LISTING_TEXT_LIMITS.titleMin)
  if (title) suggestion.title = title.replace(/\n/g, " ")

  const description = cleanText(input.description, LISTING_TEXT_LIMITS.descriptionMax, LISTING_TEXT_LIMITS.descriptionMin)
  if (description) suggestion.description = description

  const categorySlug = oneOf(input.categorySlug, AI_ASSIST_CATEGORY_SLUGS)
  if (categorySlug) suggestion.categorySlug = categorySlug

  const gender = oneOf(input.gender, LISTING_GENDERS)
  if (gender) suggestion.gender = gender

  const condition = oneOf(input.condition, LISTING_CONDITIONS)
  if (condition) suggestion.condition = condition

  const brandName = cleanOptionalAttribute(input.brandName, LISTING_TEXT_LIMITS.brandMax)
  if (brandName) suggestion.brandName = brandName

  const color = cleanOptionalAttribute(input.color, LISTING_TEXT_LIMITS.colorMax)
  if (color) suggestion.color = color

  const material = cleanOptionalAttribute(input.material, LISTING_TEXT_LIMITS.materialMax)
  if (material) suggestion.material = material

  return suggestion
}

export function parseImageDataUrl(value: unknown): { mimeType: AiAssistImageMimeType; base64: string } | null {
  if (typeof value !== "string") return null
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match) return null
  const mimeType = oneOf(match[1], AI_ASSIST_IMAGE_MIME_TYPES)
  if (!mimeType) return null
  const base64 = match[2]
  const decodedBytes = Math.floor((base64.length * 3) / 4) - (base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0)
  if (decodedBytes <= 0 || decodedBytes > AI_ASSIST_MAX_IMAGE_BYTES) return null
  return { mimeType, base64 }
}

export const AI_ASSIST_PROMPT = [
  "You help sellers on SamoSell, a Georgian marketplace for new and second-hand fashion.",
  "Look at the single product photo and describe ONLY what is visible. Never invent defects, sizes, prices or history.",
  "Write title and description in natural Georgian (Mkhedruli script).",
  `title: short, 3-${LISTING_TEXT_LIMITS.titleMax} characters, e.g. brand + item type + colour.`,
  "description: 2-4 short sentences: what it is, colour, material/style if visible, visible condition. No price, no phone numbers, no links.",
  `categorySlug: one of ${AI_ASSIST_CATEGORY_SLUGS.join(", ")}. Use footwear for any shoes, bags for bags, perfume for fragrances, accessories for belts/jewellery/hats/scarves; otherwise women, men or kids by who the clothing is for.`,
  `gender: one of ${LISTING_GENDERS.join(", ")}.`,
  `condition: one of ${LISTING_CONDITIONS.join(", ")} (new = tags or unused; like_new = no visible wear; good = light wear; fair = visible wear).`,
  "brandName: only if a logo or label is clearly readable, otherwise empty string.",
  "color and material: in Georgian, one or two words each; empty string if unsure.",
].join("\n")

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    description: { type: "STRING" },
    categorySlug: { type: "STRING", enum: [...AI_ASSIST_CATEGORY_SLUGS] },
    gender: { type: "STRING", enum: [...LISTING_GENDERS] },
    condition: { type: "STRING", enum: [...LISTING_CONDITIONS] },
    brandName: { type: "STRING" },
    color: { type: "STRING" },
    material: { type: "STRING" },
  },
  required: ["title", "description", "categorySlug", "gender", "condition"],
} as const

export class AiAssistError extends Error {
  constructor(public readonly code: "provider_error" | "provider_timeout" | "empty_result") {
    super(code)
    this.name = "AiAssistError"
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export async function requestAiListingSuggestion(
  image: { mimeType: AiAssistImageMimeType; base64: string },
  options: { apiKey: string; model?: string; fetchImpl?: FetchLike; timeoutMs?: number },
): Promise<AiListingSuggestion> {
  const model = (options.model?.trim() || AI_ASSIST_DEFAULT_MODEL).replace(/[^A-Za-z0-9._-]/g, "")
  const fetchImpl = options.fetchImpl ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? AI_ASSIST_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": options.apiKey },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: AI_ASSIST_PROMPT }, { inline_data: { mime_type: image.mimeType, data: image.base64 } }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1024,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
      signal: controller.signal,
    })
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw new AiAssistError("provider_timeout")
    throw new AiAssistError("provider_error")
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    // Log only Google's status and error reason; the request (and key) are never logged.
    let reason = ""
    try {
      const body = (await response.json()) as { error?: { status?: unknown; message?: unknown } }
      reason = [body?.error?.status, body?.error?.message]
        .filter((part): part is string => typeof part === "string")
        .join(": ")
        .slice(0, 300)
    } catch {
      // ignore unreadable error bodies
    }
    console.warn("ai_listing_assist_provider_http", response.status, model, reason)
    throw new AiAssistError("provider_error")
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new AiAssistError("provider_error")
  }

  const text = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> })?.candidates?.[0]?.content?.parts
    ?.map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("")
  if (!text) throw new AiAssistError("empty_result")

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new AiAssistError("empty_result")
  }

  const suggestion = sanitizeAiSuggestion(parsed)
  if (Object.keys(suggestion).length === 0) throw new AiAssistError("empty_result")
  return suggestion
}
