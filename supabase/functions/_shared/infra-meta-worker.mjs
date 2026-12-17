// Transport and database access are injected so local tests never contact Meta.
const mapping = { page_view:"PageView", registration_completed:"CompleteRegistration", listing_started:"StartListing", listing_published:"PublishListing", boost_checkout_started:"InitiateCheckout", boost_purchase_completed:"Purchase", buyer_contact_started:"Contact" }
export async function buildPayload(event, hash, siteUrl) {
  const name = Object.hasOwn(mapping, event.event_name) ? mapping[event.event_name] : null
  const id = event.user_id ?? event.anonymous_id
  const time = Date.parse(event.occurred_at ?? "")
  if (!name || !id || event.marketing_consent !== true || !event.event_id || !Number.isFinite(time)) return null
  const path = typeof event.path === "string" && event.path.startsWith("/") && !event.path.startsWith("//") ? event.path.split(/[?#]/)[0] : "/"
  const custom = event.amount != null ? { value:Number(event.amount), currency:"GEL", content_ids:[event.product_id ?? event.listing_id ?? "boost"], content_type:"product", ...(event.order_id ? { order_id:event.order_id } : {}) } : event.listing_id ? { content_ids:[event.listing_id] } : {}
  return { event_name:name,event_id:event.event_id,event_time:Math.floor(time/1000),action_source:"website",event_source_url:siteUrl+path,user_data:{external_id:[await hash(id)]},custom_data:custom }
}
export async function dispatchBatch(events, {hash,siteUrl,send,markSent}) {
  const valid = (await Promise.all(events.slice(0,20).map(e=>buildPayload(e,hash,siteUrl)))).filter(Boolean)
  if (!valid.length) return { claimed:events.length, sent:0, retry:0 }
  // A partial/ambiguous acknowledgement must not mark any unknown event as sent.
  // Retrying retains exactly the existing event_id.
  try {
    const receipt = await send(valid)
    if (receipt?.events_received !== valid.length) return { claimed:events.length, sent:0, retry:valid.length }
    await markSent(valid.map(e=>e.event_id))
    return { claimed:events.length, sent:valid.length, retry:0 }
  } catch { return { claimed:events.length, sent:0, retry:valid.length } }
}
