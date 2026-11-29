-- Admin support inbox triage: filter, search and paginate support chats in the
-- database instead of loading every thread into the Next.js server.
--
-- Read-only, additive. SECURITY INVOKER: existing RLS ("admins can read support
-- chats/messages", profiles) still applies; the explicit admin check below only
-- gives a clear error instead of an empty result.

create or replace function public.admin_support_inbox(
  p_view text default 'conversations',
  p_query text default null,
  p_page integer default 1,
  p_page_size integer default 30
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_view text := case
    when p_view in ('conversations', 'unread', 'waiting', 'greetings', 'all') then p_view
    else 'conversations'
  end;
  v_size integer := least(greatest(coalesce(p_page_size, 30), 1), 100);
  v_page integer := least(greatest(coalesce(p_page, 1), 1), 10000);
  v_query text := nullif(btrim(left(coalesce(p_query, ''), 120)), '');
  v_pattern text;
  v_result jsonb;
begin
  if v_uid is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = v_uid
      and p.is_admin
      and not p.is_suspended
  ) then
    raise exception using errcode = 'P0001', message = 'not_authorized';
  end if;

  if v_query is not null then
    v_pattern := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with base as (
    select
      c.id,
      c.buyer_id,
      greatest(coalesce(c.last_message_at, c.created_at), c.created_at) as sort_at,
      buyer.username as counterparty_username,
      buyer.full_name as counterparty_full_name,
      buyer.city as counterparty_city,
      buyer.avatar_url as counterparty_avatar_url,
      lm.body as last_message_body,
      lm.sender_id as last_message_sender_id,
      lm.created_at as last_message_created_at,
      exists (
        select 1
        from public.messages m
        where m.chat_id = c.id
          and m.sender_id = c.buyer_id
      ) as customer_has_written,
      (
        select count(*)::integer
        from public.messages m
        where m.chat_id = c.id
          and m.sender_id = c.buyer_id
          and m.created_at > coalesce(c.seller_last_read_at, 'epoch'::timestamptz)
      ) as unread_count
    from public.chats c
    left join public.profiles buyer on buyer.id = c.buyer_id
    left join lateral (
      select m.body, m.sender_id, m.created_at
      from public.messages m
      where m.chat_id = c.id
      order by m.created_at desc, m.id desc
      limit 1
    ) lm on true
    where c.chat_type = 'support'
      and c.seller_archived_at is null
  ),
  counts as (
    select
      count(*) filter (where customer_has_written)::integer as conversations,
      count(*) filter (where unread_count > 0)::integer as unread,
      count(*) filter (where last_message_sender_id = buyer_id and customer_has_written)::integer as waiting,
      count(*) filter (where not customer_has_written)::integer as greetings,
      count(*)::integer as total
    from base
  ),
  filtered as (
    select *
    from base b
    where (
        case v_view
          when 'conversations' then b.customer_has_written
          when 'unread' then b.unread_count > 0
          when 'waiting' then b.customer_has_written and b.last_message_sender_id = b.buyer_id
          when 'greetings' then not b.customer_has_written
          else true
        end
      )
      and (
        v_pattern is null
        or b.counterparty_full_name ilike v_pattern
        or b.counterparty_username ilike v_pattern
        or b.counterparty_city ilike v_pattern
        or b.last_message_body ilike v_pattern
        or b.id::text = lower(v_query)
      )
  ),
  page_rows as (
    select *
    from filtered
    order by (unread_count > 0) desc, sort_at desc, id desc
    limit v_size
    offset (v_page - 1) * v_size
  )
  select jsonb_build_object(
    'view', v_view,
    'page', v_page,
    'page_size', v_size,
    'total', (select count(*)::integer from filtered),
    'counts', (select to_jsonb(counts) from counts),
    'threads', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', r.id,
            'buyer_id', r.buyer_id,
            'sort_at', r.sort_at,
            'counterparty_username', r.counterparty_username,
            'counterparty_full_name', r.counterparty_full_name,
            'counterparty_city', r.counterparty_city,
            'counterparty_avatar_url', r.counterparty_avatar_url,
            'last_message_body', r.last_message_body,
            'last_message_sender_id', r.last_message_sender_id,
            'last_message_created_at', r.last_message_created_at,
            'customer_has_written', r.customer_has_written,
            'unread_count', r.unread_count
          )
          order by (r.unread_count > 0) desc, r.sort_at desc, r.id desc
        )
        from page_rows r
      ),
      '[]'::jsonb
    )
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_support_inbox(text, text, integer, integer) from public, anon;
grant execute on function public.admin_support_inbox(text, text, integer, integer) to authenticated;
