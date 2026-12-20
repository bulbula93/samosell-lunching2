-- Lets any active admin answer a SamoSell Help conversation with a photo.
-- send_chat_image_message only accepts chat participants, so it cannot serve a shared support inbox.
-- Ordinary user-to-user chats are rejected here.
create or replace function public.admin_send_support_image(
  p_chat_id uuid,
  p_body text,
  p_media_path text,
  p_mime_type text,
  p_media_size bigint,
  p_client_request_id uuid
)
returns table(message_id uuid, message_body text, message_created_at timestamptz, recipient_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_recipient_id uuid;
  v_existing public.messages%rowtype;
  v_body text := coalesce(nullif(btrim(coalesce(p_body, '')), ''), '📷 ფოტო');
  v_extension text;
  v_allowed boolean;
  v_retry_after integer;
  v_message_id uuid;
  v_created_at timestamptz;
begin
  if v_user_id is null then raise exception using errcode = 'P0001', message = 'not_authenticated'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_user_id and p.is_admin and not p.is_suspended) then
    raise exception using errcode = 'P0001', message = 'not_authorized';
  end if;
  if p_client_request_id is null then raise exception using errcode = 'P0001', message = 'request_id_required'; end if;
  if char_length(v_body) > 2000 then raise exception using errcode = 'P0001', message = 'message_too_long'; end if;

  v_extension := case p_mime_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
  if v_extension is null then raise exception using errcode = 'P0001', message = 'chat_image_invalid_type'; end if;
  if p_media_size is null or p_media_size not between 1 and 8388608 then
    raise exception using errcode = 'P0001', message = 'chat_image_invalid_size';
  end if;
  if p_media_path is null or p_chat_id is null
    or p_media_path !~ ('^' || v_user_id::text || '/' || p_chat_id::text || '/[0-9a-f-]{36}[.]' || v_extension || '$') then
    raise exception using errcode = 'P0001', message = 'chat_image_invalid_path';
  end if;

  select c.buyer_id into v_recipient_id from public.chats c where c.id = p_chat_id and c.chat_type = 'support';
  if v_recipient_id is null then raise exception using errcode = 'P0001', message = 'conversation_not_found'; end if;

  -- A repeated request returns the message that was already saved.
  select * into v_existing from public.messages m where m.sender_id = v_user_id and m.client_request_id = p_client_request_id;
  if found then
    if v_existing.chat_id <> p_chat_id or v_existing.media_path is distinct from p_media_path then
      raise exception using errcode = 'P0001', message = 'request_id_conflict';
    end if;
    return query select v_existing.id, v_existing.body, v_existing.created_at, v_recipient_id;
    return;
  end if;

  if not exists (select 1 from storage.objects o where o.bucket_id = 'chat-images' and o.name = p_media_path) then
    raise exception using errcode = 'P0001', message = 'chat_image_missing';
  end if;

  select r.allowed, r.retry_after_seconds into v_allowed, v_retry_after
  from public.consume_action_rate_limit('chat_message', 60, 20) r;
  if not coalesce(v_allowed, false) then
    raise exception using errcode = 'P0001', message = 'message_rate_limited', hint = greatest(coalesce(v_retry_after, 60), 1)::text;
  end if;

  insert into public.messages (chat_id, sender_id, body, client_request_id, message_type, media_path, media_mime_type, media_size)
  values (p_chat_id, v_user_id, v_body, p_client_request_id, 'image', p_media_path, p_mime_type, p_media_size)
  returning id, created_at into v_message_id, v_created_at;

  update public.chats set seller_last_read_at = clock_timestamp(), seller_archived_at = null
  where id = p_chat_id and chat_type = 'support';

  return query select v_message_id, v_body, v_created_at, v_recipient_id;
end;
$$;
revoke all on function public.admin_send_support_image(uuid, text, text, text, bigint, uuid) from public, anon;
grant execute on function public.admin_send_support_image(uuid, text, text, text, bigint, uuid) to authenticated;

notify pgrst, 'reload schema';
