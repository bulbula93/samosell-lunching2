-- A seller cannot remove the contact phone while a listing is active.
-- The August version of this rule (dropped in 20260830161500) also blocked
-- sellers who never had a phone from saving their profile. This one acts only
-- when an existing number is being removed, so those sellers are unaffected.
-- Changing the number stays allowed. Existing rows are not changed.
create or replace function public.protect_active_listing_seller_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.listings l
    where l.seller_id = new.id and l.status = 'active'
  ) then
    raise exception using
      errcode = '23514',
      message = 'seller_phone_required_for_active_listings';
  end if;
  return new;
end;
$$;

revoke all on function public.protect_active_listing_seller_phone() from public, anon, authenticated;

drop trigger if exists protect_active_listing_seller_phone on public.profiles;
create trigger protect_active_listing_seller_phone
before update of store_phone on public.profiles
for each row
when (
  nullif(btrim(old.store_phone), '') is not null
  and nullif(btrim(new.store_phone), '') is null
)
execute function public.protect_active_listing_seller_phone();
