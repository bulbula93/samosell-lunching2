/**
 * Seasonal brand decorations.
 *
 * Santa hat on the header logo: 1 December → 14 January inclusive, so it covers
 * New Year, Orthodox Christmas (7 Jan) and ძველით ახალი წელი (14 Jan).
 * Evaluated in Tbilisi time so the switch happens at local midnight.
 */
const TBILISI_OFFSET_MS = 4 * 60 * 60 * 1000 // Asia/Tbilisi is UTC+4, no DST

export function isSantaHatSeason(now: Date = new Date()): boolean {
  const local = new Date(now.getTime() + TBILISI_OFFSET_MS)
  const month = local.getUTCMonth() // 0 = Jan, 11 = Dec
  const day = local.getUTCDate()
  return month === 11 || (month === 0 && day <= 14)
}

/** Same window as the Santa hat — used for the home hero New Year decoration. */
export const isNewYearSeason = isSantaHatSeason
