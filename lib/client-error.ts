export const CLIENT_ERROR_TYPES = ["error", "unhandledrejection", "error_page"] as const
type ClientErrorType = (typeof CLIENT_ERROR_TYPES)[number]

export type ClientErrorSummary = { type: ClientErrorType; route: string; message: string; location: string; device: string }

const MAX_MESSAGE_LENGTH = 200
const KNOWN_SEGMENTS = /^[a-z][a-z-]{0,30}$/
// The segment after these names a listing, a person or a conversation.
const PRIVATE_PARENTS: Record<string, string> = {
  listing: "[slug]", seller: "[username]", chats: "[id]", chat: "[id]", listings: "[id]", payments: "[id]", edit: "[id]",
}
const STATIC_CHILDREN = new Set(["new", "history"])

function text(value: unknown) {
  return typeof value === "string" ? value : ""
}

/** /seller/nino?x=1 -> /seller/[username]: enough to find the page, not the person. */
export function clientErrorRoute(value: unknown) {
  const segments = text(value).split(/[?#]/)[0].split("/").filter(Boolean).slice(0, 5)
  const safe = segments.map((segment, index) => {
    const parent = segments[index - 1]
    if (parent && Object.hasOwn(PRIVATE_PARENTS, parent) && !STATIC_CHILDREN.has(segment)) return PRIVATE_PARENTS[parent]
    return KNOWN_SEGMENTS.test(segment) ? segment : "[id]"
  })
  return `/${safe.join("/")}`
}

/** Removes anything that could identify a person before the text reaches a log. */
export function clientErrorMessage(value: unknown) {
  const cleaned = text(value)
    .slice(0, 2000)
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
    .replace(/\b(?:https?|wss?|blob):\S+/gi, "[url]")
    .replace(/\beyJ[\w-]+(?:\.[\w-]+)*/g, "[token]")
    .replace(/[^\s@"'<>()]+@[^\s@"'<>()]+/g, "[email]")
    .replace(/\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi, "[id]")
    .replace(/\+?\d[\d\s().-]{5,}\d/g, "[number]")
    .replace(/(["'`„“])[^"'`„“”]{41,}(["'`“”])/g, "$1[text]$2")
    .replace(/\b[\w-]{40,}\b/g, "[token]")
    .replace(/\s+/g, " ")
    .trim()
  return cleaned.slice(0, MAX_MESSAGE_LENGTH) || "unknown"
}

/** Our own bundle file and line, or only the kind of a foreign script. */
function clientErrorLocation(source: unknown, line: unknown, column: unknown, ownHost: string) {
  const raw = text(source)
  if (!raw) return "unknown"
  if (/^(?:chrome|moz|safari-web|safari)-extension:/i.test(raw)) return "browser-extension"
  try {
    const url = new URL(raw)
    if (url.host !== ownHost) return "external-script"
    const file = url.pathname.startsWith("/_next/") ? url.pathname.split("/").pop()?.replace(/[^\w.%-]/g, "").slice(0, 80) : "page"
    const at = [line, column].filter((part) => Number.isSafeInteger(part) && Number(part) >= 0).join(":")
    return `${file || "page"}${at ? `:${at}` : ""}`
  } catch {
    return "unknown"
  }
}

function clientErrorDevice(userAgent: string) {
  const app = /Instagram/i.test(userAgent) ? "instagram-app" : /FBAN|FBAV/i.test(userAgent) ? "facebook-app" : /TikTok|musical_ly/i.test(userAgent) ? "tiktok-app" : "browser"
  const system = /iPhone|iPad|iPod/i.test(userAgent) ? "ios" : /Android/i.test(userAgent) ? "android" : "desktop"
  return `${system}/${app}`
}

export function summarizeClientError(payload: unknown, context: { host: string; userAgent: string }): ClientErrorSummary | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null
  const input = payload as Record<string, unknown>
  const type = CLIENT_ERROR_TYPES.find((item) => item === input.type)
  if (!type) return null
  return {
    type,
    route: clientErrorRoute(input.path),
    message: clientErrorMessage(input.message),
    location: clientErrorLocation(input.source, input.line, input.column, context.host),
    device: clientErrorDevice(context.userAgent),
  }
}
