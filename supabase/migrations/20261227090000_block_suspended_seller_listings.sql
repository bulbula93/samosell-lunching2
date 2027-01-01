-- A suspended account cannot publish a listing.
-- Suspending a user already archives their active and reserved listings
-- (admin_set_user_control), but nothing in the database stopped the account
-- from inserting a new active listing or switching an archived one back to
-- active afterwards. The app hides suspended sellers in several places; this
-- makes the rule hold for every client, admins included, until the account is
-- restored.
--
-- Only a change INTO "active" is checked. Editing a listing that is already
-- active, drafts, archiving, marking sold and deleting stay allowed, so a
-- suspended user can still clean up. Existing rows are not changed.
create or replace function public.prevent_suspended_seller_active_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and old.status = 'active'
     and old.seller_id is not distinct from new.seller_id then
    return new;
  end if;

  if exists (
    select 1 from public.profiles p
    where p.id = new.seller_id and p.is_suspended is true
  ) then
    raise exception using
      errcode = '42501',
      message = 'seller_suspended_cannot_publish';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_suspended_seller_active_listing() from public, anon, authenticated;

drop trigger if exists prevent_suspended_seller_active_listing on public.listings;
create trigger prevent_suspended_seller_active_listing
before insert or update of status, seller_id on public.listings
for each row
when (new.status = 'active')
execute function public.prevent_suspended_seller_active_listing();
