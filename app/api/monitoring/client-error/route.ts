import { NextResponse } from "next/server"
import { readBoundedRequestBody } from "@/lib/bounded-request-body"
import { summarizeClientError } from "@/lib/client-error"

const MAX_BODY_BYTES = 8192
const BOT_UA = /bot|crawler|spider|headless|lighthouse|pagespeed|pingdom|uptime|monitor/i

// Anyone can call this address, so the body is untrusted: it is bounded, and
// only the cleaned summary is logged, never the payload itself.
export async function POST(request: Request) {
  const done = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } })
  const { origin: ownOrigin, host } = new URL(request.url)
  const origin = request.headers.get("origin")
  if (origin && origin !== ownOrigin) return new NextResponse(null, { status: 403 })
  const userAgent = request.headers.get("user-agent") ?? ""
  if (BOT_UA.test(userAgent)) return done()

  try {
    const summary = summarizeClientError(JSON.parse(await readBoundedRequestBody(request, MAX_BODY_BYTES)), { host, userAgent })
    if (summary) {
      console.error(`[client_error] ${summary.message} | ${summary.type} | ${summary.route} | ${summary.location} | ${summary.device}`)
    }
  } catch {
    // Malformed or oversized report: nothing useful to log.
  }
  return done()
}
