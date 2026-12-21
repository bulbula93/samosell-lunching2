const MAX_REPORTS_PER_PAGE_LOAD = 5
const reported = new Set<string>()

function describe(reason: unknown) {
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`
  if (reason && typeof reason === "object" && "message" in reason && typeof reason.message === "string") return reason.message
  return typeof reason === "string" ? reason : "non_error_rejection"
}

/** Sends one browser error. The server removes personal data before logging it. */
export function reportClientError(type: "error" | "unhandledrejection" | "error_page", reason: unknown, place: { source?: string; line?: number; column?: number } = {}) {
  try {
    const message = describe(reason).slice(0, 1000)
    // Browsers raise this harmless notice themselves; nothing is broken.
    if (message.includes("ResizeObserver loop")) return
    const key = `${type}|${message}|${place.source ?? ""}|${place.line ?? ""}`
    if (reported.has(key) || reported.size >= MAX_REPORTS_PER_PAGE_LOAD) return
    reported.add(key)
    navigator.sendBeacon?.("/api/monitoring/client-error", JSON.stringify({ type, message, path: window.location.pathname, ...place }))
  } catch {
    // Reporting must never cause another error.
  }
}
