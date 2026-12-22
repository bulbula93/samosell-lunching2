-- Let an admin start an official SamoSell Help conversation with any user.
--
-- Support threads are normally created by the welcome trigger at sign-up, so
-- accounts created before that trigger existed have none, and the admin could
-- only reach them through a direct chat that shows the admin's own profile.
-- This function returns the user's existing Help thread, or creates an empty
-- one. It sends no message and no notification: the admin writes the first
-- message from /admin/support/chats/<id>, which uses admin_send_support_message.
--
-- Additive only: no table, policy or existing function changes.

create or replace function public.admin_open_support_chat(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := auth.uid();
  v_chat_id uuid;
begin
  if v_admin_id is null then
    raise exception using errcode = 'P0001', message = 'not_authenticated';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = v_admin_id
      and p.is_admin
      and not p.is_suspended
  ) then
    raise exception using errcode = 'P0001', message = 'not_authorized';
  end if;

  -- Admins answer Help threads; they never sit on the customer side of one.
  if p_user_id is null
     or p_user_id = v_admin_id
     or not exists (
       select 1
       from public.profiles p
       where p.id = p_user_id
         and not p.is_admin
     ) then
    raise exception using errcode = 'P0001', message = 'support_user_invalid';
  end if;

  select c.id
    into v_chat_id
  from public.chats c
  where c.chat_type = 'support'
    and c.buyer_id = p_user_id
  limit 1;

  if v_chat_id is not null then
    return v_chat_id;
  end if;

  insert into public.chats (
    listing_id,
    buyer_id,
    seller_id,
    chat_type,
    buyer_last_read_at,
    seller_last_read_at
  )
  values (
    null,
    p_user_id,
    v_admin_id,
    'support',
    null,
    clock_timestamp()
  )
  on conflict (buyer_id) where chat_type = 'support'
    do nothing
  returning id into v_chat_id;

  if v_chat_id is null then
    select c.id
      into v_chat_id
    from public.chats c
    where c.chat_type = 'support'
      and c.buyer_id = p_user_id
    limit 1;
  end if;

  return v_chat_id;
end;
$$;

revoke all on function public.admin_open_support_chat(uuid) from public, anon;
grant execute on function public.admin_open_support_chat(uuid) to authenticated;

notify pgrst, 'reload schema';
