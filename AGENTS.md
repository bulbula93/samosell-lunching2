<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# SamoSell

Live Georgian marketplace for new and second-hand clothing (https://samosell.ge). Real users and real payments depend on it. Next.js App Router, Supabase, Tailwind CSS 4, hosted on Vercel.

## Commands

Use pnpm, not npm: the lockfile is `pnpm-lock.yaml` and CI installs with `--frozen-lockfile`. `node_modules/next/dist/docs/` exists only after `pnpm install --frozen-lockfile`.

CI requires all of these:

- `pnpm exec tsc --noEmit`
- `pnpm lint`
- `pnpm test` (slow; while iterating, run one file with `pnpm exec vitest run <file>`)
- `node scripts/build-with-public-fixture.mjs` (builds without a real database; plain `pnpm build` needs Supabase environment variables)

## Deployment

- A push or merge to `main` deploys to production. Work on a branch and open a pull request; merge only when the owner asks.
- Vercel builds previews only for branches named `preview/**`.
- With `NEXT_PUBLIC_PREVIEW_READ_ONLY=true`, a preview blocks writes, and `proxy.ts` allows only a fixed list of public pages. A 403 `preview_read_only` there is intended. A new public page must be added to that list to be visible.

## Data access

Choose the Supabase client by who is asking:

- `lib/supabase/server.ts`: the signed-in user's session, in server components, actions and routes.
- `lib/supabase/client.ts`: the browser.
- `lib/supabase/public-server.ts`: anonymous public reads on the server.
- `lib/supabase/admin.ts`: the service role, which bypasses row-level security. Use it only in server code, after checking that the caller is allowed to do the action.

Guard pages and actions with `requireAuthenticatedUser` or `requireAdminUser` from `lib/auth.ts`.

`lib/public-marketplace-cache.ts` is shared between all visitors, so only anonymous public reads may go through it: never sessions, cookies, favorites or blocks. After a successful change to public listings or sellers, call `invalidatePublicMarketplace()`; after a change to ads, call `invalidatePublicAds()`. Otherwise visitors keep seeing old data.

## Database

- New schema changes go in `supabase/migrations/` as `YYYYMMDDHHMMSS_name.sql`. The numbered files directly under `supabase/` are the original setup, and the README's list of them is out of date.
- Adding a migration file does not apply it. Apply to production only when the owner asks, and say in the pull request whether it has been applied and whether the code depends on it.

## Payments

Flitt and TBC code is in `lib/flitt*.ts`, `lib/tbc*.ts` and `lib/boost*.ts`, with callbacks under `app/api/payments/flitt/` and `app/api/tbc/`. The Supabase function `supabase/functions/flitt-callback` is a separate, sandbox-only callback; do not use it for live payments. Do not loosen signature, amount or order-status checks to make a test or a flow pass.

## Categories

There are two lists, and they differ:

- Buyers' catalog, `CATALOG_SECTION_OPTIONS` in `lib/catalog-taxonomy.ts`: women, men, accessories, perfume, kids. Footwear, bags and vintage are item types there, not sections, but each still has its own public `/catalog/<name>` page.
- Sellers' listing form, `SECTION_DEFINITIONS` in `lib/listing-categories.ts`: the same five plus footwear, bags and vintage.

A category change usually needs both lists checked, along with `lib/catalog-urls.ts`, which handles catalog addresses and redirects.

## Product rules

- User-facing text is in Georgian, except the Russian landing page in `app/ru/`.
- The tagline is "ახალი და მეორადი ტანსაცმლის ონლაინ პლატფორმა" (`SITE_TAGLINE` in `lib/site.ts`). Do not call the site "ტანსაცმლის ონლაინ ბაზარი".
- Sellers may use any listing title. The title field shows a hint but enforces no minimum word count.
- A listing's phone number comes from the seller's profile. The database refuses an active listing without one, and refuses removing the number while a listing is active.
- Colors and fonts are defined as variables in `app/globals.css`. Use those instead of new hard-coded values.

## Reporting

Say which checks you ran and their results. If something was not tested, such as a real payment or a phone browser, say so.
