import { BoundedBodyError, readBoundedRequestBody } from "@/lib/bounded-request-body"
import {
  AI_ASSIST_MAX_BODY_BYTES,
  AiAssistError,
  isAiAssistConfigured,
  parseImageDataUrl,
  requestAiListingSuggestion,
} from "@/lib/ai-listing-assist"
import { enforceRateLimit } from "@/lib/rate-limit"
import { createClient } from "@/lib/supabase/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 30

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
}

function json(data: Record<string, unknown>, status = 200) {
  return Response.json(data, { status, headers })
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin")
  if (origin && origin !== new URL(request.url).origin) {
    return json({ error: "forbidden" }, 403)
  }

  if (!isAiAssistConfigured()) {
    return json({ error: "ai_disabled" }, 503)
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return json({ error: "not_authenticated" }, 401)
  }

  let body: unknown
  try {
    body = JSON.parse(await readBoundedRequestBody(request, AI_ASSIST_MAX_BODY_BYTES))
  } catch (error) {
    const status = error instanceof BoundedBodyError ? error.httpStatus : 400
    return json({ error: status === 413 ? "image_too_large" : "invalid_body" }, status)
  }

  const image = parseImageDataUrl((body as { image?: unknown } | null)?.image)
  if (!image) {
    return json({ error: "invalid_image" }, 400)
  }

  // Counted against the existing per-user photo-upload budget (60/hour), so this
  // needs no database migration and cannot be used for unlimited provider calls.
  try {
    await enforceRateLimit(supabase, "listing_upload")
  } catch (error) {
    return json({ error: "rate_limited", message: error instanceof Error ? error.message : "" }, 429)
  }

  try {
    const suggestion = await requestAiListingSuggestion(image, {
      apiKey: String(process.env.GEMINI_API_KEY),
      model: process.env.GEMINI_MODEL,
    })
    return json({ suggestion })
  } catch (error) {
    const code = error instanceof AiAssistError ? error.code : "provider_error"
    console.warn("ai_listing_assist_failed", code)
    return json({ error: code }, code === "empty_result" ? 422 : 502)
  }
}
