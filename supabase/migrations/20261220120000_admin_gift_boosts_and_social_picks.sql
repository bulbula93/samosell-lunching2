-- Admin picks, 2026-12-20
-- 1) Admins can give any paid listing package for free, and take a free one back.
-- 2) Admins can choose which listings the AI marketing planner may use.
-- Payment activation logic (activate_listing_boost_order, Flitt, TBC) is NOT changed.

-- 1a. A distinct, always-zero payment method keeps gifts out of revenue numbers.
alter table public.listing_boost_orders drop constraint if exists listing_boost_orders_payment_method_check;
alter table public.listing_boost_orders add constraint listing_boost_orders_payment_method_check
  check (payment_method = any (array['bank_transfer','manual_cash','card_external','tbc_checkout','flitt','promo_first_vip','admin_gift']));
alter table public.listing_boost_orders drop constraint if exists listing_boost_orders_admin_gift_is_free_check;
alter table public.listing_boost_orders add constraint listing_boost_orders_admin_gift_is_free_check
  check (payment_method is distinct from 'admin_gift' or (amount = 0 and payment_provider is null and paid_at is null));

alter table public.admin_audit_log drop constraint if exists admin_audit_log_action_check;
alter table public.admin_audit_log add constraint admin_audit_log_action_check check (action = any (array[
  'listing.hide', 'listing.restore', 'listing.reclassify',
  'listing.boost_gift', 'listing.boost_gift_remove', 'listing.social_pick',
  'user.suspend', 'user.restore', 'seller.verify', 'seller.unverify',
  'category.update', 'support.review', 'support.resolve', 'support.close', 'support.reopen'
]));

-- 1b. Give a package to one or more listings. Each week is one ordinary order row, so the existing
-- expiry job, stacking rules and order history keep working unchanged.
create or replace function public.admin_gift_listing_boosts(p_listing_ids uuid[], p_product_id text, p_weeks integer default 1)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_currency text;
  v_id uuid;
  v_listing public.listings%rowtype;
  v_order_id uuid;
  v_result jsonb;
  v_granted integer := 0;
  v_skipped integer := 0;
begin
  if v_actor is null then raise exception using errcode = 'P0001', message = 'not_authenticated'; end if;
  if not public.is_current_user_admin() then raise exception using errcode = 'P0001', message = 'not_authorized'; end if;
  if p_weeks is null or p_weeks not between 1 and 4 then raise exception using errcode = 'P0001', message = 'invalid_weeks'; end if;
  if coalesce(cardinality(p_listing_ids), 0) not between 1 and 50 then raise exception using errcode = 'P0001', message = 'invalid_listings'; end if;

  select p.currency into v_currency from public.listing_boost_products p where p.id = p_product_id and p.is_active;
  if not found then raise exception using errcode = 'P0001', message = 'invalid_product'; end if;

  -- Fixed order avoids deadlocks between two simultaneous bulk requests.
  for v_id in select distinct x from unnest(p_listing_ids) x where x is not null order by x loop
    select * into v_listing from public.listings where id = v_id for update;
    if not found or v_listing.status <> 'active' or v_listing.cover_image_url is null
      or exists (select 1 from public.profiles s where s.id = v_listing.seller_id and s.is_suspended)
      -- A double click or a retried request must not add the same gift twice.
      or exists (select 1 from public.listing_boost_orders o
                 where o.listing_id = v_id and o.product_id = p_product_id and o.payment_method = 'admin_gift'
                   and o.status = 'active' and o.created_at > now() - interval '1 minute')
      -- An open unpaid order for the same package would collide; the admin resolves it first.
      or exists (select 1 from public.listing_boost_orders o
                 where o.listing_id = v_id and o.product_id = p_product_id
                   and o.status in ('pending_payment', 'under_review', 'approved'))
    then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    for i in 1..p_weeks loop
      v_order_id := gen_random_uuid();
      insert into public.listing_boost_orders (id, listing_id, seller_id, product_id, status, payment_method, amount, currency, notes)
      values (v_order_id, v_id, v_listing.seller_id, p_product_id, 'approved', 'admin_gift', 0, v_currency, null);
      v_result := public.activate_listing_boost_order(v_order_id, v_actor, null, 'admin');
    end loop;

    insert into public.admin_audit_log (actor_id, action, target_listing_id, target_user_id, metadata)
    values (v_actor, 'listing.boost_gift', v_id, v_listing.seller_id,
      jsonb_build_object('product_id', p_product_id, 'weeks', p_weeks, 'ends_at', v_result -> 'ends_at'));
    v_granted := v_granted + 1;
  end loop;

  return jsonb_build_object('granted', v_granted, 'skipped', v_skipped);
end;
$$;
revoke all on function public.admin_gift_listing_boosts(uuid[], text, integer) from public, anon;
grant execute on function public.admin_gift_listing_boosts(uuid[], text, integer) to authenticated;

-- 1c. Take back a free package. Paid orders can never be touched here: real money needs a refund.
create or replace function public.admin_remove_free_boost(p_listing_id uuid, p_product_id text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_seller uuid;
  v_count integer;
begin
  if v_actor is null then raise exception using errcode = 'P0001', message = 'not_authenticated'; end if;
  if not public.is_current_user_admin() then raise exception using errcode = 'P0001', message = 'not_authorized'; end if;
  select seller_id into v_seller from public.listings where id = p_listing_id for update;
  if not found then raise exception using errcode = 'P0001', message = 'listing_not_found'; end if;

  update public.listing_boost_orders
  set status = 'cancelled', cancelled_at = now(), reviewed_by = v_actor
  where listing_id = p_listing_id and product_id = p_product_id and status = 'active'
    and payment_method in ('admin_gift', 'promo_first_vip') and amount = 0 and paid_at is null;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception using errcode = 'P0001', message = 'free_boost_not_found'; end if;

  perform private.reconcile_listing_boost_state(p_listing_id);
  insert into public.admin_audit_log (actor_id, action, target_listing_id, target_user_id, metadata)
  values (v_actor, 'listing.boost_gift_remove', p_listing_id, v_seller,
    jsonb_build_object('product_id', p_product_id, 'orders', v_count));
  return v_count;
end;
$$;
revoke all on function public.admin_remove_free_boost(uuid, text) from public, anon;
grant execute on function public.admin_remove_free_boost(uuid, text) to authenticated;

-- 2a. Admin choices for AI marketing. queued + used_at null = waiting for the next plan.
create table if not exists public.social_listing_picks (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  mode text not null check (mode in ('queued', 'blocked')),
  picked_by uuid references public.profiles(id) on delete set null,
  picked_at timestamptz not null default now(),
  used_at timestamptz
);
create index if not exists social_listing_picks_picked_by_idx on public.social_listing_picks (picked_by);
alter table public.social_listing_picks enable row level security;
drop policy if exists social_listing_picks_admin_read on public.social_listing_picks;
create policy social_listing_picks_admin_read on public.social_listing_picks for select to authenticated
  using (exists (select 1 from public.profiles where id = (select auth.uid()) and is_admin = true));
revoke all on public.social_listing_picks from anon, authenticated;
grant select on public.social_listing_picks to authenticated;
grant select, update on public.social_listing_picks to service_role;

-- true = the planner uses only the admin's picks and never chooses listings by itself.
alter table public.social_control add column if not exists picks_only boolean not null default false;

create or replace function public.admin_set_social_picks(p_listing_ids uuid[], p_mode text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_count integer := 0;
  v_row record;
begin
  if v_actor is null then raise exception using errcode = 'P0001', message = 'not_authenticated'; end if;
  if not public.is_current_user_admin() then raise exception using errcode = 'P0001', message = 'not_authorized'; end if;
  if p_mode is null or p_mode not in ('queued', 'blocked', 'clear') then raise exception using errcode = 'P0001', message = 'invalid_mode'; end if;
  if coalesce(cardinality(p_listing_ids), 0) not between 1 and 50 then raise exception using errcode = 'P0001', message = 'invalid_listings'; end if;

  for v_row in
    select l.id, l.seller_id from public.listings l
    where l.id = any (p_listing_ids)
      and (p_mode <> 'queued' or (l.status = 'active' and l.cover_image_url is not null))
    order by l.id
  loop
    if p_mode = 'clear' then
      delete from public.social_listing_picks where listing_id = v_row.id;
    else
      insert into public.social_listing_picks (listing_id, mode, picked_by, picked_at, used_at)
      values (v_row.id, p_mode, v_actor, clock_timestamp(), null)
      on conflict (listing_id) do update
        set mode = excluded.mode, picked_by = excluded.picked_by, used_at = null,
            -- Pressing the button again keeps the item's place in the queue.
            picked_at = case when public.social_listing_picks.mode = excluded.mode and public.social_listing_picks.used_at is null
                             then public.social_listing_picks.picked_at else excluded.picked_at end;
    end if;
    insert into public.admin_audit_log (actor_id, action, target_listing_id, target_user_id, metadata)
    values (v_actor, 'listing.social_pick', v_row.id, v_row.seller_id, jsonb_build_object('mode', p_mode));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.admin_set_social_picks(uuid[], text) from public, anon;
grant execute on function public.admin_set_social_picks(uuid[], text) to authenticated;
