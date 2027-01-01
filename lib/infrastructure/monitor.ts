import "server-only"
import { Client } from "pg"
import { isLocalInfrastructureTarget } from "./local-target.mjs"

type Metric = { label: string; value: string; available: boolean }
const queries = [
  ["Database bytes", "select pg_database_size(current_database())::text as value"],
  ["Storage bytes", "select coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0)::text as value from storage.objects"],
  ["Public tables without RLS", "select count(*)::text as value from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity"],
  ["Active Cron jobs", "select count(*)::text as value from cron.job where active"],
  ["Cron failures (7d)", "select count(*)::text as value from cron.job_run_details where start_time > now()-interval '7 days' and status='failed'"],
  ["HTTP failed responses (retained, 24h)", "select count(*)::text as value from net._http_response where created > now()-interval '24 hours' and (status_code >= 400 or timed_out or error_msg is not null)"],
  ["Meta unsent, consented (raw, not eligible backlog)", "select count(*)::text as value from public.growth_events where marketing_consent and meta_sent_at is null"],
  ["Meta unsent with attempts", "select count(*)::text as value from public.growth_events where marketing_consent and meta_sent_at is null and meta_attempts > 0"],
  ["Push failed deliveries", "select count(*)::text as value from public.push_deliveries where status='failed'"],
] as const

export async function readLocalInfrastructure(): Promise<Metric[] | null> {
  const url = process.env.INFRA_LOCAL_DATABASE_URL
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL_ENV || process.env.INFRA_MONITOR_ENABLED !== "true" || !isLocalInfrastructureTarget(url)) return null
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 3000, statement_timeout: 3000, query_timeout: 4000 })
  try {
    await client.connect()
    const identity = await client.query("select current_database() as db")
    if (identity.rows[0]?.db !== "postgres") return null
    const result: Metric[] = []
    for (const [label, sql] of queries) {
      try {
        await client.query("begin read only")
        const row = await client.query<{ value: string }>(sql)
        await client.query("commit")
        result.push({ label, value: row.rows[0]?.value ?? "—", available: Boolean(row.rows[0]) })
      } catch {
        await client.query("rollback").catch(() => undefined)
        result.push({ label, value: "—", available: false })
      }
    }
    return result
  } catch { return null } finally { await client.end().catch(() => undefined) }
}
