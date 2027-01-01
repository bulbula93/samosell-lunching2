-- A username that is already taken must not abort the whole signup.
-- Before: profiles_username_key raised inside the auth.users trigger and
-- Supabase Auth answered /signup with HTTP 500.
-- Existing profiles and the unique constraint are not changed.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_base text := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'username'), ''),
    'user_' || substr(new.id::text, 1, 8)
  );
  v_username text := v_base;
begin
  for v_attempt in 1..6 loop
    insert into public.profiles (id, username, full_name)
    values (new.id, v_username, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
    on conflict do nothing;

    if found or exists (select 1 from public.profiles p where p.id = new.id) then
      return new;
    end if;

    -- The last attempt uses the full user id, which cannot collide by chance.
    v_username := case
      when v_attempt < 5 then v_base || '_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)
      else 'user_' || replace(new.id::text, '-', '')
    end;
  end loop;

  raise exception 'profile_username_unavailable';
end;
$function$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
