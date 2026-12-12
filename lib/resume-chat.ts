// Keep intent on the auth return URL, including when an email opens a new tab.
// A plain listing return (e.g. after tapping the heart) never requests a chat.
export function messageReturnPath(listingPath: string) {
  const url = new URL(listingPath, "https://samosell.ge")
  url.searchParams.set("compose", "1")
  return url.pathname + url.search
}

export function wantsListingChat(path?: string) {
  if (!path?.startsWith("/listing/")) return false
  const url = new URL(path, "https://samosell.ge")
  return /^\/listing\/[^/]+$/.test(url.pathname) && url.searchParams.get("compose") === "1"
}

export function consumeChatIntent(listingSlug: string) {
  const url = new URL(window.location.href)
  if (!wantsListingChat(url.pathname + url.search) || url.pathname !== "/listing/" + encodeURIComponent(listingSlug)) return false
  url.searchParams.delete("compose")
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
  return true
}
