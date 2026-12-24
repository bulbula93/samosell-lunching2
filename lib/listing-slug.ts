// Shared by the listing page, the proxy guard and the sitemap, so the sitemap
// never lists an address that the listing page would answer with 404.
export const LISTING_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i
export const LISTING_SLUG_MAX_LENGTH = 160

export function isValidListingSlug(value: string) {
  return value.length > 0 && value.length <= LISTING_SLUG_MAX_LENGTH && LISTING_SLUG_PATTERN.test(value)
}
