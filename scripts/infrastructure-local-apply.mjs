import { readFile } from "node:fs/promises"
import { Client } from "pg"
import { isLocalInfrastructureTarget } from "../lib/infrastructure/local-target.mjs"

const url = process.env.INFRA_LOCAL_DATABASE_URL
if (process.env.VERCEL_ENV || process.env.INFRA_LOCAL_APPLY !== "true" || !isLocalInfrastructureTarget(url)) {
  throw new Error("Local-only: explicit opt-in and loopback Supabase DB on port 54322 required")
}
const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000, statement_timeout: 10000 })
await client.connect()
try {
  const result = await client.query("select current_database() as db, current_user as role")
  if (result.rows[0]?.db !== "postgres" || result.rows[0]?.role !== "postgres") throw new Error("Unexpected local database identity")
  const sql = await readFile(new URL("../supabase/optimization/infrastructure-local-candidate.sql", import.meta.url), "utf8")
  await client.query(sql)
  const verified = await client.query("select count(*)::int as policies from pg_policies where schemaname='public' and tablename='profile_mode_snapshots'")
  if (verified.rows[0]?.policies !== 4) throw new Error("Policy verification failed")
  console.log("Local SQL candidate applied; four owner policies found. Run role-based regression tests separately.")
} finally { await client.end() }
