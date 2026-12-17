import { describe, expect, it, vi } from "vitest"
import { isLocalInfrastructureTarget } from "../lib/infrastructure/local-target.mjs"
import { buildPayload, dispatchBatch } from "../supabase/functions/_shared/infra-meta-worker.mjs"

const event = { event_name:"page_view", event_id:"fixture-event-1", anonymous_id:"fixture-anon", marketing_consent:true, occurred_at:"2026-12-17T10:00:00Z", path:"/catalog?private=x" }
const hash = async () => "hashed-fixture"
describe("infrastructure isolation", () => {
  it("allows only explicit loopback PostgreSQL", () => {
    expect(isLocalInfrastructureTarget("postgresql://postgres:postgres@127.0.0.1:54322/postgres")).toBe(true)
    for (const value of ["postgresql://postgres@db.example.supabase.co:5432/postgres","postgresql://postgres@127.0.0.1:5432/postgres","postgresql://postgres@127.0.0.1:54322/postgres?host=remote","https://localhost:54322/postgres","postgresql://localhost.evil.test:54322/postgres"]) expect(isLocalInfrastructureTarget(value)).toBe(false)
  })
})
describe("Meta batch fixture worker", () => {
  it("preserves event id and strips query string", async () => {
    const result = await buildPayload(event,hash,"https://fixture.invalid")
    expect(result).toMatchObject({event_name:"PageView",event_id:event.event_id,event_source_url:"https://fixture.invalid/catalog"})
    expect(await buildPayload({...event,marketing_consent:false},hash,"https://fixture.invalid")).toBeNull()
  })
  it("does not mark partial or failed batches as delivered", async () => {
    const markSent = vi.fn(async () => undefined)
    const options = {hash,siteUrl:"https://fixture.invalid",markSent,send:async()=>({events_received:0})}
    expect(await dispatchBatch([event],options)).toMatchObject({sent:0,retry:1})
    expect(markSent).not.toHaveBeenCalled()
    expect(await dispatchBatch([event],{...options,send:async()=>{throw Error("timeout")}})).toMatchObject({sent:0,retry:1})
    expect(markSent).not.toHaveBeenCalled()
  })
  it("marks only fully acknowledged event ids", async () => {
    const markSent = vi.fn(async () => undefined)
    const send = vi.fn(async () => ({events_received:1}))
    expect(await dispatchBatch([event,{...event,event_id:"no-consent",marketing_consent:false}],{hash,siteUrl:"https://fixture.invalid",send,markSent})).toMatchObject({sent:1,retry:0})
    expect(markSent).toHaveBeenCalledWith([event.event_id])
  })
})
