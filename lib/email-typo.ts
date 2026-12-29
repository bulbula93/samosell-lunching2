// Suggests a fix for a mistyped domain of a common mail provider, such as
// "gmai.com" or "gamil.com". A confirmation email sent there never arrives,
// and the account stays unconfirmed. This is only a hint: the visitor can
// still register with the address as typed.

const KNOWN_DOMAINS = [
  "gmail.com",
  "yahoo.com",
  "icloud.com",
  "mail.ru",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "yandex.ru",
  "inbox.ru",
] as const

// Real providers one letter away from a known one. Never "correct" these.
const REAL_LOOKALIKES = new Set(["mail.com", "ymail.com", "email.com", "gmx.com", "live.ru", "mail.ua"])

const KNOWN = new Set<string>(KNOWN_DOMAINS)

// Damerau-Levenshtein (optimal string alignment) distance, enough for one
// swapped, missing, extra or wrong letter.
function editDistance(a: string, b: string) {
  const rows = a.length + 1
  const cols = b.length + 1
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0))
  for (let i = 0; i < rows; i += 1) d[i][0] = i
  for (let j = 0; j < cols; j += 1) d[0][j] = j
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

export function suggestEmailFix(email: string): string | null {
  const value = email.trim()
  const at = value.lastIndexOf("@")
  if (at < 1 || at === value.length - 1) return null
  const local = value.slice(0, at)
  const domain = value.slice(at + 1).toLowerCase()
  if (KNOWN.has(domain)) return null

  if (REAL_LOOKALIKES.has(domain)) return null

  for (const candidate of KNOWN_DOMAINS) {
    if (editDistance(domain, candidate) === 1) return `${local}@${candidate}`
  }
  return null
}
