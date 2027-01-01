import "server-only"
import { createHash } from "node:crypto"
import { isIP } from "node:net"
import { cookieConsent } from "@/lib/browser-preferences"
import type { GrowthEvent } from "./shared"

type MatchKeys = {
  fbc?: string
  fbp?: string
  client_ip_address?: string
  client_user_agent?: string
  em?: string[]
}
type Identity = { eventId: string; eventName: "page_view" | "listing_started"; anonymousId: string; userId: string | null }
export type MetaMatchContext = Identity & { capturedAt: number; keys: MatchKeys }
const COOKIE_AGE = 90 * 86400_000
const MAX_EVENT_AGE = 120_000
const CLICK_ID = /^[A-Za-z0-9_-]{1,512}$/

function readCookie(header: string, name: string) {
  const raw = header.split(";").map(part => part.trim()).find(part => part.startsWith(name + "="))
  try { return raw ? decodeURIComponent(raw.slice(name.length + 1)) : undefined } catch { return undefined }
}

function validatedCookie(raw: string | undefined, kind: "fbc" | "fbp", now: number) {
  if (!raw || raw.length > 550) return undefined
  const match = /^fb\.\d{1,2}\.(\d{13})\.([A-Za-z0-9_-]{1,512})$/.exec(raw)
  if (!match) return undefined
  const timestamp = Number(match[1])
  if (timestamp > now + 60_000 || timestamp < now - COOKIE_AGE) return undefined
  if (kind === "fbp" && !/^\d{1,32}$/.test(match[2])) return undefined
  return raw
}

// Capture only an actual click from an existing cookie or a same-origin
// landing URL. Never invent an ID or retain the entire referrer.
function currentClick(request: Request) {
  try {
    const ref = new URL(request.headers.get("referer") ?? "")
    if (ref.origin !== new URL(request.url).origin) return undefined
    const clicks = ref.searchParams.getAll("fbclid")
    return clicks.length === 1 && CLICK_ID.test(clicks[0]) ? clicks[0] : undefined
  } catch { return undefined }
}

// Request-scoped and disabled by default. No new persistent identity store,
// no logging and no new browser cookie. Do not apply this to queued events
// belonging to another request, user or browser.
export function collectMetaMatchContext(request: Request, identity: Identity, verifiedEmail?: string | null, now = Date.now()): MetaMatchContext | undefined {
  if (process.env.META_CAPI_MATCH_KEYS_ENABLED !== "true" || process.env.META_CAPI_ENABLED !== "true") return undefined
  const cookie = request.headers.get("cookie") ?? ""
  const consent = cookieConsent(cookie)
  if (!consent?.analytics || !consent.marketing) return undefined
  if (identity.eventName !== "page_view" && identity.eventName !== "listing_started") return undefined
  const keys: MatchKeys = {}
  const existingClick = validatedCookie(readCookie(cookie, "_fbc"), "fbc", now)
  const click = currentClick(request)
  if (click) keys.fbc = existingClick?.endsWith("." + click) ? existingClick : "fb.1." + now + "." + click
  else if (existingClick) keys.fbc = existingClick
  const fbp = validatedCookie(readCookie(cookie, "_fbp"), "fbp", now)
  if (fbp) keys.fbp = fbp
  const ua = request.headers.get("user-agent")
  if (ua && ua.length <= 1024 && !/[\x00-\x1f\x7f]/.test(ua)) keys.client_user_agent = ua
  // Accept only a single valid address on Vercel, not user-provided body
  // fields, arbitrary forwarded chains, or the app server's own address.
  const ip = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for")?.trim() : undefined
  if (ip && isIP(ip)) keys.client_ip_address = ip
  const email = identity.userId ? verifiedEmail?.trim().toLowerCase() : undefined
  if (email && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    keys.em = [createHash("sha256").update(email).digest("hex")]
  }
  return { ...identity, capturedAt: now, keys }
}

export function matchKeysForEvent(event: GrowthEvent, context?: MetaMatchContext): MatchKeys {
  if (!context || process.env.META_CAPI_ENABLED !== "true" || process.env.META_CAPI_MATCH_KEYS_ENABLED !== "true" || !event.marketing_consent) return {}
  if (event.event_id !== context.eventId || event.event_name !== context.eventName || event.anonymous_id !== context.anonymousId || (event.user_id ?? null) !== context.userId) return {}
  const time = Date.parse(event.occurred_at ?? "")
  const age = Date.now() - context.capturedAt
  if (!Number.isFinite(time) || !Number.isFinite(age) || age < 0 || age > MAX_EVENT_AGE || Math.abs(time - context.capturedAt) > MAX_EVENT_AGE) return {}
  return context.keys
}
