import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "npm:@supabase/supabase-js@2.57.4"
import { readDefaultSupabaseSecretKey } from "../_shared/supabase-secret.ts"
import { dispatchBatch } from "../_shared/infra-meta-worker.mjs"

const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } })
Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error:"method_not_allowed" })
  // Local-only fixture worker. No live Graph API requests, hosted deployment or scheduling.
  const url = Deno.env.get("SUPABASE_URL") ?? ""
  if (Deno.env.get("INFRA_META_LOCAL_ENABLED") !== "true" || !["http://kong:8000","http://127.0.0.1:54321","http://localhost:54321"].includes(url)) return json(403, { error:"local_only" })
  const secret = Deno.env.get("INFRA_META_LOCAL_SECRET")
  if (!secret || secret.length < 32 || req.headers.get("authorization") !== "Bearer "+secret) return json(401, { error:"unauthorized" })
  let key: string
  try { key = readDefaultSupabaseSecretKey(Deno.env.get("SUPABASE_SECRET_KEYS")) } catch { return json(503, { error:"config_missing" }) }
  const db = createClient(url,key,{ auth:{persistSession:false,autoRefreshToken:false} })
  const {data,error} = await db.rpc("claim_growth_meta_events",{p_user_id:null,p_limit:20})
  if (error || !Array.isArray(data)) return json(503,{error:"claim_failed"})
  const result = await dispatchBatch(data,{
    hash:async (id: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(id))),x=>x.toString(16).padStart(2,"0")).join(""),
    siteUrl:"https://fixture.invalid",
    // Deterministic synthetic acknowledgement, local fixture DB only.
    send:async (batch: unknown[]) => ({events_received:batch.length}),
    markSent:async (ids: string[]) => {
      const {error:saveError} = await db.from("growth_events").update({meta_sent_at:new Date().toISOString(),meta_claimed_at:null}).in("event_id",ids)
      if (saveError) throw Error("mark_failed")
    }
  })
  return json(200,{...result,mode:"local_simulation_no_meta_delivery"})
})
