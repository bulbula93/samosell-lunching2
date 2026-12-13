/**
 * Client-side impression de-duplication.
 *
 * The home ad carousel remounts its banner (and therefore AdImpressionTracker)
 * every rotation, so without this guard the same impression is re-sent every
 * few seconds. The server already de-duplicates per 10-minute bucket via the
 * unique `ad_events.dedupe_key`, so every repeat was a wasted function
 * invocation plus a rejected INSERT.
 *
 * The window matches the server's EVENT_BUCKET_MS so counting semantics stay the
 * same: one impression per ad + placement + page per visitor per ~10 minutes.
 */
export const AD_IMPRESSION_DEDUPE_MS = 10 * 60 * 1000

const STORAGE_KEY = "samosell:ad-impressions:v1"
const memory = new Map<string, number>()

type StorageLike = Pick<Storage, "getItem" | "setItem">

function getStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null
  } catch {
    return null
  }
}

function readStored(storage: StorageLike | null, now: number): Record<string, number> {
  if (!storage) return {}
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) || "{}")
    if (!parsed || typeof parsed !== "object") return {}
    const fresh: Record<string, number> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && now - value < AD_IMPRESSION_DEDUPE_MS) fresh[key] = value
    }
    return fresh
  } catch {
    return {}
  }
}

export function adImpressionKey(adId: string, placementKey: string, pagePath: string) {
  return [adId, placementKey, pagePath].join("|")
}

/**
 * Returns true when this impression should be sent now and records it as sent.
 * Returns false when the same impression was already sent within the window.
 */
export function claimAdImpression(
  adId: string,
  placementKey: string,
  pagePath: string,
  now = Date.now(),
  storage: StorageLike | null = getStorage(),
): boolean {
  const key = adImpressionKey(adId, placementKey, pagePath)

  const inMemory = memory.get(key)
  if (inMemory !== undefined && now - inMemory < AD_IMPRESSION_DEDUPE_MS) return false

  const stored = readStored(storage, now)
  const persisted = stored[key]
  if (persisted !== undefined) {
    memory.set(key, persisted)
    return false
  }

  memory.set(key, now)
  stored[key] = now
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(stored))
  } catch {
    // Storage full or blocked (private mode): in-memory guard still applies.
  }
  return true
}

/** Test helper. */
export function resetAdImpressionMemory() {
  memory.clear()
}
