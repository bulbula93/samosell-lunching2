export const PUBLIC_QUERY_TIMEOUT_MS = 15000

/**
 * Where the deadline was detected:
 * - "deadline": the timer fired while the request was in flight;
 * - "late-response": a response arrived after the budget was already spent;
 * - "pre-launch": execution resumed after the budget before the request started.
 * "late-response" and "pre-launch" mean the function was paused (e.g. frozen
 * after the response was sent), not that the database was slow.
 */
export type QueryTimeoutPhase = "deadline" | "late-response" | "pre-launch"

/** Coarse buckets keep the log message stable enough to group in Vercel. */
export function elapsedBucket(elapsedMs: number, timeoutMs: number) {
  if (elapsedMs < timeoutMs + 5_000) return "under-20s"
  if (elapsedMs < 60_000) return "20-60s"
  return "over-60s"
}

export class QueryTimeoutError extends Error {
  readonly code = "query_timeout"

  constructor(
    readonly timeoutMs: number,
    readonly phase: QueryTimeoutPhase = "deadline",
    readonly elapsedMs: number = timeoutMs,
  ) {
    super(`Public query exceeded ${timeoutMs}ms [${phase}, elapsed ${elapsedBucket(elapsedMs, timeoutMs)}]`)
    this.name = "TimeoutError"
  }
}

/** Abort the transport AND stop waiting even when a transport ignores cancellation. */
export async function withQueryTimeout<T>(
  query: { abortSignal(signal: AbortSignal): PromiseLike<T> } | ((signal: AbortSignal) => PromiseLike<T>),
  timeoutMs = PUBLIC_QUERY_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController()
  const startedAt = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new QueryTimeoutError(timeoutMs, "deadline", Date.now() - startedAt))
        controller.abort()
      }, timeoutMs)
    })
    const request = Promise.resolve().then(() => {
      // Execution may resume after suspension before its deadline timer runs.
      // Do not launch a new network request with an already exhausted budget.
      const elapsed = Date.now() - startedAt
      if (elapsed >= timeoutMs) {
        controller.abort()
        throw new QueryTimeoutError(timeoutMs, "pre-launch", elapsed)
      }
      return typeof query === "function"
        ? query(controller.signal)
        : query.abortSignal(controller.signal)
    }).then((value) => {
      // A suspended function/event loop can resume with the response callback
      // ahead of its timer. Do not accept that late response as within budget.
      const elapsed = Date.now() - startedAt
      if (elapsed >= timeoutMs) {
        controller.abort()
        throw new QueryTimeoutError(timeoutMs, "late-response", elapsed)
      }
      return value
    })
    return await Promise.race([request, deadline])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Keep read-only catalog failures in the existing explicit retry UI, not a 500. */
export async function withQueryTimeoutResult<T>(
  query: Parameters<typeof withQueryTimeout<T>>[0],
  timeoutMs = PUBLIC_QUERY_TIMEOUT_MS,
) {
  try {
    return await withQueryTimeout(query, timeoutMs)
  } catch (error) {
    if (!(error instanceof QueryTimeoutError)) throw error
    return {
      data: null,
      count: null,
      error: { code: error.code, message: "Public data temporarily unavailable", details: "", hint: "" },
      status: 504,
      statusText: "Gateway Timeout",
    }
  }
}
