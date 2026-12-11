/**
 * Remembers, for this browser tab only, which listing a guest wanted to message
 * before being sent to sign in / register. After auth the same listing opens its
 * message composer; nothing is sent until the user presses the send button.
 */
const KEY = "samosell:resume-chat"

export function rememberChatIntent(listingSlug: string) {
  try { window.sessionStorage.setItem(KEY, listingSlug) } catch { /* storage unavailable */ }
}

/** Returns true once when the stored intent matches the listing, then clears it. */
export function consumeChatIntent(listingSlug: string) {
  try {
    if (window.sessionStorage.getItem(KEY) !== listingSlug) return false
    window.sessionStorage.removeItem(KEY)
    return true
  } catch { return false }
}
