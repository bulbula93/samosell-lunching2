-- Offers and interest alerts.
--   1. A seller can make a price offer inside a chat the buyer already started.
--   2. A seller can send one discount offer per listing to people who favourited it.
--      The seller sees only a count; a buyer stays anonymous until they accept.
--   3. The seller hears that a listing was favourited (at most once a day per listing).
--   4. Followers hear about a newly published listing (at most one per seller per 3 hours).
--
-- Additive: one column with a default, one table, new functions and triggers.
-- respond_chat_offer and enqueue_notification_push are replaced in place; buyer offers
-- keep their current behaviour. Idempotent; safe to re-run.
-- Rollback: drop triggers favorites_notify_seller, listings_notify_followers and
-- listings_notify_followers_insert, drop the
-- new functions and public.listing_favorite_offers. Restore respond_chat_offer from
-- 20260831062649 and enqueue_notification_push from 20260831071609.

alter table public.chat_offers
  add column if not exists initiated_by text not null default 'buyer';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chat_offers_initiated_by_check') then
    alter table public.chat_offers
      add constraint chat_offers_initiated_by_check check (initiated_by in ('buyer', 'seller'));
  end if;
end;
$$;

create or replace function public.create_seller_chat_offer(p_chat_id uuid, p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_chat public.chats%rowtype;
  v_listing public.listings%rowtype;
  v_offer public.chat_offers%rowtype;
begin
  if v_actor is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_chat_id is null or p_amount is null then
    raise exception using errcode = '22023', message = 'invalid_offer';
  end if;

  select c.* into v_chat
  from public.chats c
  where c.id = p_chat_id and c.seller_id = v_actor
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'offer_not_allowed';
  end if;

  perform private.assert_chat_commerce_allowed(v_actor, v_chat.buyer_id, v_chat.seller_id);

  select l.* into v_listing
  from public.listings l
  where l.id = v_chat.listing_id and l.seller_id = v_actor
  for update;

  if not found or v_listing.status <> 'active' then
    raise exception using errcode = '22023', message = 'listing_unavailable';
  end if;

  if round(p_amount, 2) <= 0 or p_amount > v_listing.price then
    raise exception using errcode = '22023', message = 'invalid_offer_amount';
  end if;

  -- No unsolicited offers: the buyer has to have written first.
  if not exists (
    select 1 from public.messages m
    where m.chat_id = v_chat.id and m.sender_id = v_chat.buyer_id
  ) then
    raise exception using errcode = '22023', message = 'offer_not_allowed';
  end if;

  if exists (
    select 1 from public.chat_offers o
    where o.chat_id = v_chat.id
      and o.initiated_by = 'seller'
      and o.created_at > now() - interval '30 seconds'
  ) then
    raise exception using errcode = 'P0001', message = 'offer_rate_limited';
  end if;

  update public.chat_offers
  set status = 'withdrawn', responded_at = now()
  where chat_id = v_chat.id and status = 'pending';

  insert into public.chat_offers (
    chat_id, listing_id, buyer_id, seller_id, amount, currency, initiated_by
  ) values (
    v_chat.id, v_listing.id, v_chat.buyer_id, v_chat.seller_id, round(p_amount, 2), 'GEL', 'seller'
  ) returning * into v_offer;

  insert into public.notifications (
    user_id, type, title, body, href, actor_id, listing_id, chat_id, event_key, metadata
  ) values (
    v_chat.buyer_id,
    'offer_created',
    'გამყიდველი ფასს გთავაზობს',
    format('„%s“ — გამყიდველი %s ₾-ს გთავაზობს.', v_listing.title, trim(to_char(v_offer.amount, 'FM999999990.00'))),
    '/dashboard/chats/' || v_chat.id,
    v_actor,
    v_listing.id,
    v_chat.id,
    'chat_offer:' || v_offer.id || ':created',
    jsonb_build_object('offer_id', v_offer.id, 'amount', v_offer.amount, 'currency', v_offer.currency)
  ) on conflict (event_key) do nothing;

  return jsonb_build_object('id', v_offer.id, 'status', v_offer.status, 'amount', v_offer.amount);
end;
$$;

revoke all on function public.create_seller_chat_offer(uuid, numeric) from public, anon;
grant execute on function public.create_seller_chat_offer(uuid, numeric) to authenticated;

-- The party that did not make the offer answers it.
create or replace function public.respond_chat_offer(p_offer_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_offer public.chat_offers%rowtype;
  v_listing public.listings%rowtype;
  v_next_status text;
begin
  if v_actor is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_offer_id is null or p_action not in ('accept', 'reject') then
    raise exception using errcode = '22023', message = 'invalid_offer_action';
  end if;

  select o.* into v_offer
  from public.chat_offers o
  where o.id = p_offer_id
    and v_actor = case when o.initiated_by = 'seller' then o.buyer_id else o.seller_id end
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'offer_not_found';
  end if;

  perform private.assert_chat_commerce_allowed(v_actor, v_offer.buyer_id, v_offer.seller_id);

  if v_offer.status <> 'pending' then
    raise exception using errcode = '22023', message = 'offer_already_resolved';
  end if;

  select l.* into v_listing
  from public.listings l
  where l.id = v_offer.listing_id and l.seller_id = v_offer.seller_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'listing_not_found';
  end if;

  if p_action = 'accept' then
    if v_listing.status <> 'active' then
      raise exception using errcode = '22023', message = 'listing_unavailable';
    end if;
    v_next_status := 'accepted';

    update public.chat_offers
    set status = 'rejected', responded_at = now()
    where listing_id = v_listing.id and status = 'pending' and id <> v_offer.id;

    update public.listings
    set status = 'reserved', reserved_for_user_id = v_offer.buyer_id
    where id = v_listing.id;
  else
    v_next_status := 'rejected';
  end if;

  update public.chat_offers
  set status = v_next_status, responded_at = now()
  where id = v_offer.id
  returning * into v_offer;

  insert into public.notifications (
    user_id, type, title, body, href, actor_id, listing_id, chat_id, event_key, metadata
  ) values (
    case when v_offer.initiated_by = 'seller' then v_offer.seller_id else v_offer.buyer_id end,
    case when v_next_status = 'accepted' then 'offer_accepted' else 'offer_rejected' end,
    case when v_next_status = 'accepted' then 'შეთავაზება მიღებულია' else 'შეთავაზება არ მიიღეს' end,
    case
      when v_offer.initiated_by = 'seller' and v_next_status = 'accepted' then format('მყიდველმა შენი %s ₾ შეთავაზება მიიღო. ნივთი მისთვის დაიჯავშნა.', trim(to_char(v_offer.amount, 'FM999999990.00')))
      when v_offer.initiated_by = 'seller' then format('მყიდველმა შენი %s ₾ შეთავაზება არ მიიღო.', trim(to_char(v_offer.amount, 'FM999999990.00')))
      when v_next_status = 'accepted' then format('შენი %s ₾ შეთავაზება მიღებულია და ნივთი შენთვის დაიჯავშნა.', trim(to_char(v_offer.amount, 'FM999999990.00')))
      else format('შენი %s ₾ შეთავაზება გამყიდველმა არ მიიღო.', trim(to_char(v_offer.amount, 'FM999999990.00')))
    end,
    '/dashboard/chats/' || v_offer.chat_id,
    v_actor,
    v_offer.listing_id,
    v_offer.chat_id,
    'chat_offer:' || v_offer.id || ':' || v_next_status,
    jsonb_build_object('offer_id', v_offer.id, 'amount', v_offer.amount, 'status', v_next_status)
  ) on conflict (event_key) do nothing;

  return jsonb_build_object(
    'id', v_offer.id,
    'status', v_offer.status,
    'amount', v_offer.amount,
    'currency', v_offer.currency,
    'responded_at', v_offer.responded_at
  );
end;
$$;

revoke all on function public.respond_chat_offer(uuid, text) from public, anon;
grant execute on function public.respond_chat_offer(uuid, text) to authenticated;

create table if not exists public.listing_favorite_offers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  expires_at timestamptz not null default now() + interval '7 days',
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (listing_id, buyer_id),
  check (buyer_id <> seller_id)
);

create index if not exists listing_favorite_offers_buyer_idx on public.listing_favorite_offers (buyer_id);
create index if not exists listing_favorite_offers_seller_idx on public.listing_favorite_offers (seller_id);

alter table public.listing_favorite_offers enable row level security;
revoke all on table public.listing_favorite_offers from public, anon, authenticated;
grant select on table public.listing_favorite_offers to authenticated;

-- Buyers only. The seller must not learn who favourited the listing.
drop policy if exists listing_favorite_offers_select_buyer on public.listing_favorite_offers;
create policy listing_favorite_offers_select_buyer
on public.listing_favorite_offers for select to authenticated
using (buyer_id = (select auth.uid()));

create or replace function private.favorite_offer_candidates(p_listing_id uuid)
returns table (buyer_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select f.user_id
  from public.favorites f
  join public.listings l on l.id = f.listing_id
  join public.profiles p on p.id = f.user_id
  where f.listing_id = p_listing_id
    and f.user_id <> l.seller_id
    and not p.is_suspended
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = f.user_id and b.blocked_id = l.seller_id)
         or (b.blocker_id = l.seller_id and b.blocked_id = f.user_id)
    )
    and not exists (
      select 1 from public.listing_favorite_offers o
      where o.listing_id = f.listing_id and o.buyer_id = f.user_id
    )
$$;

revoke all on function private.favorite_offer_candidates(uuid) from public, anon, authenticated;

create or replace function public.get_favorite_offer_counts(p_listing_ids uuid[])
returns table (listing_id uuid, candidate_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, (select count(*)::integer from private.favorite_offer_candidates(l.id))
  from public.listings l
  where l.id = any (p_listing_ids[1:50])
    and l.seller_id = auth.uid()
    and l.status = 'active'
    and l.sale_type <> 'gift'
    and l.favorites_count > 0
$$;

revoke all on function public.get_favorite_offer_counts(uuid[]) from public, anon;
grant execute on function public.get_favorite_offer_counts(uuid[]) to authenticated;

create or replace function public.send_favorite_offers(p_listing_id uuid, p_amount numeric)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_listing public.listings%rowtype;
  v_amount numeric := round(p_amount, 2);
  v_sent integer := 0;
begin
  if v_actor is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_actor and p.is_suspended) then
    raise exception using errcode = 'P0001', message = 'account_suspended';
  end if;

  select l.* into v_listing
  from public.listings l
  where l.id = p_listing_id and l.seller_id = v_actor
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'offer_not_allowed';
  end if;
  if v_listing.status <> 'active' or v_listing.sale_type = 'gift' then
    raise exception using errcode = '22023', message = 'listing_unavailable';
  end if;
  -- A discount, so strictly below the listed price.
  if v_amount is null or v_amount <= 0 or v_amount >= v_listing.price then
    raise exception using errcode = '22023', message = 'invalid_discount_amount';
  end if;

  with sent as (
    insert into public.listing_favorite_offers (listing_id, buyer_id, seller_id, amount)
    select v_listing.id, c.buyer_id, v_actor, v_amount
    from private.favorite_offer_candidates(v_listing.id) c
    limit 200
    on conflict (listing_id, buyer_id) do nothing
    returning id, buyer_id
  ), notified as (
    insert into public.notifications (
      user_id, type, title, body, href, actor_id, listing_id, event_key, metadata
    )
    select
      sent.buyer_id,
      'favorite_offer',
      'ფასდაკლება შენს რჩეულ ნივთზე',
      format('„%s“ — გამყიდველი გთავაზობს %s ₾-ად (ფასი: %s ₾). შეთავაზება 7 დღე მოქმედებს.',
        v_listing.title,
        trim(to_char(v_amount, 'FM999999990.00')),
        trim(to_char(v_listing.price, 'FM999999990.00'))),
      '/listing/' || v_listing.slug,
      v_actor,
      v_listing.id,
      'favorite_offer:' || sent.id,
      jsonb_build_object('offer_id', sent.id, 'amount', v_amount)
    from sent
    on conflict (event_key) do nothing
  )
  select count(*)::integer into v_sent from sent;

  return v_sent;
end;
$$;

revoke all on function public.send_favorite_offers(uuid, numeric) from public, anon;
grant execute on function public.send_favorite_offers(uuid, numeric) to authenticated;

-- Accepting opens (or reuses) the chat, records the agreed price and reserves the listing,
-- exactly like a seller accepting a buyer's offer. Returns the chat id, or null on decline.
create or replace function public.respond_favorite_offer(p_offer_id uuid, p_action text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_offer public.listing_favorite_offers%rowtype;
  v_listing public.listings%rowtype;
  v_chat_id uuid;
  v_amount numeric;
  v_amount_text text;
begin
  if v_actor is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;
  if p_offer_id is null or p_action is null or p_action not in ('accept', 'decline') then
    raise exception using errcode = '22023', message = 'invalid_offer_action';
  end if;

  select o.* into v_offer
  from public.listing_favorite_offers o
  where o.id = p_offer_id and o.buyer_id = v_actor
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'offer_not_found';
  end if;
  if v_offer.status <> 'pending' then
    raise exception using errcode = '22023', message = 'offer_already_resolved';
  end if;

  if p_action = 'decline' then
    update public.listing_favorite_offers
    set status = 'declined', responded_at = now()
    where id = v_offer.id;
    return null;
  end if;

  if v_offer.expires_at <= now() then
    raise exception using errcode = '22023', message = 'offer_expired';
  end if;

  perform private.assert_chat_commerce_allowed(v_actor, v_offer.buyer_id, v_offer.seller_id);

  select l.* into v_listing
  from public.listings l
  where l.id = v_offer.listing_id and l.seller_id = v_offer.seller_id
  for update;

  if not found or v_listing.status <> 'active' or v_listing.sale_type = 'gift' or exists (
    select 1 from public.profiles p where p.id = v_offer.seller_id and p.is_suspended
  ) then
    raise exception using errcode = '22023', message = 'listing_unavailable';
  end if;

  -- The public price may have dropped below the offer since it was sent.
  v_amount := least(v_offer.amount, v_listing.price);
  v_amount_text := trim(to_char(v_amount, 'FM999999990.00'));

  insert into public.chats (listing_id, buyer_id, seller_id, buyer_last_read_at)
  values (v_listing.id, v_actor, v_offer.seller_id, now())
  on conflict (listing_id, buyer_id, seller_id) do update set buyer_archived_at = null
  returning id into v_chat_id;

  insert into public.messages (chat_id, sender_id, body)
  values (v_chat_id, v_actor, 'ვიღებ შეთავაზებას: ' || v_amount_text || ' ₾.');

  update public.chat_offers
  set status = case when chat_id = v_chat_id then 'withdrawn' else 'rejected' end, responded_at = now()
  where listing_id = v_listing.id and status = 'pending';

  insert into public.chat_offers (
    chat_id, listing_id, buyer_id, seller_id, amount, currency, initiated_by, status, responded_at
  ) values (
    v_chat_id, v_listing.id, v_actor, v_offer.seller_id, v_amount, 'GEL', 'seller', 'accepted', now()
  );

  update public.listings
  set status = 'reserved', reserved_for_user_id = v_actor
  where id = v_listing.id;

  update public.listing_favorite_offers
  set status = 'accepted', responded_at = now()
  where id = v_offer.id;

  insert into public.notifications (
    user_id, type, title, body, href, actor_id, listing_id, chat_id, event_key, metadata
  ) values (
    v_offer.seller_id,
    'offer_accepted',
    'შეთავაზება მიღებულია',
    format('მყიდველმა „%s“-ზე შენი %s ₾ შეთავაზება მიიღო. ნივთი მისთვის დაიჯავშნა.', v_listing.title, v_amount_text),
    '/dashboard/chats/' || v_chat_id,
    v_actor,
    v_listing.id,
    v_chat_id,
    'favorite_offer:' || v_offer.id || ':accepted',
    jsonb_build_object('offer_id', v_offer.id, 'amount', v_amount, 'status', 'accepted')
  ) on conflict (event_key) do nothing;

  return v_chat_id;
end;
$$;

revoke all on function public.respond_favorite_offer(uuid, text) from public, anon;
grant execute on function public.respond_favorite_offer(uuid, text) to authenticated;

-- Neither actor_id nor the key identifies who favourited. A failed alert never blocks the heart.
create or replace function public.notify_listing_favorited()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, type, title, body, href, listing_id, event_key)
  select
    l.seller_id,
    'listing_favorited',
    'შენი ნივთი მოიწონეს',
    format('„%s“ ვიღაცამ რჩეულებში დაამატა.', l.title)
      || case when l.sale_type = 'gift' then '' else ' შეგიძლია ფასდაკლება შესთავაზო.' end,
    '/dashboard/listings' || coalesce('?q=' || l.public_id, ''),
    l.id,
    format('listing_favorited:%s:%s', l.id, (now() at time zone 'Asia/Tbilisi')::date)
  from public.listings l
  where l.id = new.listing_id
    and l.status = 'active'
    and l.seller_id <> new.user_id
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = new.user_id and b.blocked_id = l.seller_id)
         or (b.blocker_id = l.seller_id and b.blocked_id = new.user_id)
    )
  on conflict (event_key) do nothing;
  return new;
exception when others then
  raise warning 'notify_listing_favorited failed: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.notify_listing_favorited() from public, anon, authenticated;

drop trigger if exists favorites_notify_seller on public.favorites;
create trigger favorites_notify_seller
after insert on public.favorites
for each row execute function public.notify_listing_favorited();

-- A failed alert never blocks publishing.
create or replace function public.notify_followers_of_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (
    user_id, type, title, body, href, actor_id, listing_id, event_key
  )
  select
    f.follower_id,
    'followed_seller_listing',
    'ახალი ნივთი გამოწერილი გამყიდველისგან',
    left(coalesce(nullif(btrim(seller.full_name), ''), seller.username, 'გამყიდველი') || ': „' || new.title || '“ — '
      || case when new.sale_type = 'gift' then 'ჩუქება'
              else trim(to_char(new.price, 'FM999999990.00')) || ' ₾' end, 500),
    '/listing/' || new.slug,
    new.seller_id,
    new.id,
    format('followed_listing:%s:%s', new.id, f.follower_id)
  from public.user_follows f
  join public.profiles follower on follower.id = f.follower_id and not follower.is_suspended
  join public.profiles seller on seller.id = f.following_id and not seller.is_suspended
  where f.following_id = new.seller_id
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = f.follower_id and b.blocked_id = new.seller_id)
         or (b.blocker_id = new.seller_id and b.blocked_id = f.follower_id)
    )
    -- A shop uploading twenty items in a row produces one alert, not twenty.
    and not exists (
      select 1 from public.notifications recent
      where recent.user_id = f.follower_id
        and recent.actor_id = new.seller_id
        and recent.type = 'followed_seller_listing'
        and recent.created_at > now() - interval '3 hours'
    )
  on conflict (event_key) do nothing;
  return new;
exception when others then
  raise warning 'notify_followers_of_listing failed: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.notify_followers_of_listing() from public, anon, authenticated;

drop trigger if exists listings_notify_followers on public.listings;
drop trigger if exists listings_notify_followers_insert on public.listings;
create trigger listings_notify_followers_insert
after insert on public.listings
for each row when (new.status = 'active')
execute function public.notify_followers_of_listing();

-- published_at is null only for drafts, so sold/reserved -> active does not alert again.
create trigger listings_notify_followers
after update of status on public.listings
for each row when (new.status = 'active' and old.status <> 'active' and old.published_at is null)
execute function public.notify_followers_of_listing();

create or replace function public.enqueue_notification_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enqueued integer := 0;
begin
  if new.type not in (
    'chat_started',
    'chat_message',
    'offer_created',
    'offer_accepted',
    'offer_rejected',
    'reservation_created',
    'reservation_released',
    'saved_search_match',
    'price_drop',
    'review_request',
    'listing_favorited',
    'favorite_offer',
    'followed_seller_listing'
  ) then
    return new;
  end if;

  insert into public.push_deliveries(notification_id, subscription_id)
  select new.id, s.id
  from public.push_subscriptions s
  where s.user_id = new.user_id
    and s.is_active
  on conflict (notification_id, subscription_id) do nothing;

  get diagnostics v_enqueued = row_count;
  if v_enqueued > 0 then
    perform public.request_push_dispatch();
  end if;

  return new;
end;
$$;

revoke all on function public.enqueue_notification_push() from public, anon, authenticated;
