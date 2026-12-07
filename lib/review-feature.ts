/**
 * Seller reviews ("შეფასებები") are paused for now.
 *
 * Everything is kept: components/reviews/*, lib/reviews.ts,
 * app/reviews/actions.ts, the `listing_reviews` table, its RLS policies and
 * all stored reviews. While this is false the public UI hides reviews, pages
 * skip the review queries, and the server action refuses new submissions.
 *
 * To bring reviews back, set this to `true` — no migration is needed.
 */
export const REVIEWS_ENABLED = false
