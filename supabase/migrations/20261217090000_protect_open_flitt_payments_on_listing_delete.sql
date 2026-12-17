-- A Flitt checkout link can be paid for 10 hours. Deleting the listing cascades to
-- the order and the payment attempt, so a later payment would leave no record.
-- The 12-hour window ends by itself, so an abandoned checkout never blocks forever.
create or replace function private.prevent_listing_delete_with_payment_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.listing_boost_orders o
    where o.listing_id = old.id
      and (
        o.paid_at is not null
        or exists (
          select 1
          from public.flitt_payment_attempts a
          where a.boost_order_id = o.id
            and a.status in ('approved', 'reversed')
        )
      )
  ) then
    raise exception using errcode = 'P0001', message = 'listing_has_payment_history';
  end if;

  if exists (
    select 1
    from public.listing_boost_orders o
    where o.listing_id = old.id
      and o.payment_provider = 'flitt'
      and o.status in ('pending_payment', 'under_review', 'approved')
      and coalesce(o.checkout_session_started_at, o.created_at) > now() - interval '12 hours'
  ) then
    raise exception using errcode = 'P0001', message = 'listing_has_open_payment';
  end if;

  return old;
end;
$$;

revoke all on function private.prevent_listing_delete_with_payment_history() from public, anon, authenticated;
