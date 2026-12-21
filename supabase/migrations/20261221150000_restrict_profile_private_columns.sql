-- Stop bulk reading of seller phone numbers through the public API.
-- Before: anon and authenticated could SELECT every profiles column, so all
-- store_phone values were readable without pressing the reveal button.
--
-- DEPLOY ORDER: the application code that reads store_phone with the service
-- role must already be live. Applying this first breaks the listing, seller,
-- profile and admin pages.
--
-- is_admin stays readable for authenticated on purpose: about 20 RLS policies
-- check it with a subquery that runs as the caller.
-- Column grants do not extend to new columns. A later migration that adds a
-- profiles column must grant it explicitly, or the API cannot read it.
do $$
declare
  v_unknown text;
begin
  select string_agg(column_name, ', ') into v_unknown
  from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles'
    and column_name not in (
      'id','username','full_name','avatar_url','bio','city','is_seller_verified','created_at','updated_at',
      'is_admin','seller_type','store_logo_url','store_banner_url','store_phone','store_whatsapp','store_telegram',
      'store_instagram','store_facebook','store_website','store_hours','store_address','store_map_url',
      'is_suspended','tiktok_username','tiktok_live_until','store_hero'
    );
  if v_unknown is not null then
    raise exception 'profiles has columns this migration does not know: %', v_unknown;
  end if;
end $$;

revoke select on table public.profiles from public, anon, authenticated;

grant select (
  id, username, full_name, avatar_url, bio, city, is_seller_verified, created_at, updated_at,
  seller_type, store_logo_url, store_banner_url, store_whatsapp, store_telegram, store_instagram,
  store_facebook, store_website, store_hours, store_address, store_map_url, is_suspended,
  tiktok_username, tiktok_live_until, store_hero
) on table public.profiles to anon, authenticated;

grant select (is_admin) on table public.profiles to authenticated;

-- Unused by the application, and it reads store_phone as the caller.
revoke select on table public.seller_trust_summary from public, anon, authenticated;

notify pgrst, 'reload schema';
