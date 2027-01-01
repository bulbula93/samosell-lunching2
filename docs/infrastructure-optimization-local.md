# Infrastructure optimization — isolated draft

Do not merge, deploy, link CLI to a hosted project, resume QA, or enable billing. This branch is deliberately outside preview/**. Production configuration and data are unchanged. Only sanitized synthetic data may be restored locally.

## Implemented in the draft
- Shared admin guard rejects suspended accounts. SQL candidate changes the database admin helper to match and optimizes four owner RLS policies; four FK indexes are candidates. Existing RPC grants remain unchanged pending per-function authorization tests.
- Notification refresh consumes queued refresh to avoid redundant counts. Existing shared subscription/store and cleanup retained; inbox-wide subscription changes require benchmark and cross-chat correctness tests.
- Public profile images reuse existing client compression at 256/512/1600px. Unique paths, no overwrite, immutable cache; listing signed uploads use one-year cache. Existing object URLs untouched.
- Local-only admin Infrastructure Monitor exposes fixed aggregate queries; no user data or SQL text. Not available in Preview or Production. HTTP response count only covers retained pg_net data, not a durable delivery log.
- Local-only Edge worker prototype uses existing claim RPC and identical event IDs, bounded batch, injectable synthetic acknowledgement. It never sends to Meta and leaves current Vercel delivery untouched. No cron is installed. Not a live replacement.

## Test locally
Use an existing sanitized baseline, as historical migrations are not reproducible from an empty DB. Install local Supabase CLI/Docker independently; never link to hosted project. Use explicit loopback database URL at port 54322. After restoring the baseline run:
`INFRA_LOCAL_APPLY=true INFRA_LOCAL_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres node scripts/infrastructure-local-apply.mjs`
SQL is outside migrations deliberately; generate a migration with the CLI only after verification. Test owner, stranger, suspended admin and service-role behavior with synthetic accounts; inspect all public SECURITY DEFINER RPCs, column grants, triggers, storage ownership and payment idempotency. Run pnpm exec tsc --noEmit, pnpm lint, pnpm test and fixture build. Verify no calls to production. For monitor set INFRA_MONITOR_ENABLED=true and INFRA_LOCAL_DATABASE_URL only in local development. For worker set INFRA_META_LOCAL_ENABLED=true and a fixture-only secret of at least 32 chars; test with local gateway and synthetic events only. No real Meta token needed.

## Remaining acceptance gates
- Review all admin routes (including direct is_admin checks) and RPCs; validate privacy of public columns. Do not blanket revoke grants or remove indexes. Verify SQL with EXPLAIN on synthetic workloads.
- Add behavioral auth and storage integration tests against local baseline; verify stale cache behavior when a new photo replaces an old one and preserve original until update succeeds.
- Test subscription lifecycle with multiple mounts, reconnect, hidden tab and two users. Measure Realtime/DB changes; do not claim savings from static code.
- Before a real CAPI worker, test consent revocation immediately before dispatch, lease fencing on completion, expired/ineligible events, partial ack, timeout, 429/5xx, replay, Meta dedup parity, and provider test events. Define safe handover and rollback; no simultaneous dual workers. Existing Vercel delivery remains active.
- Before production monitoring, add least privilege isolated read role, bounded collection, persistent aggregate delivery outcome telemetry and freshness/retention. Validate push status schema. Vercel CPU/billing and CDN cache ratio remain unavailable.
- Verify VIP expiry and push retry behavior; no changes to payments, external publishing or cron schedules in this draft. Queue extension not required.
