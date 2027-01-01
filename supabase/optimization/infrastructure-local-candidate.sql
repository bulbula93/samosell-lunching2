-- REVIEW ONLY: outside supabase/migrations; never run against a hosted project.
-- Run through the loopback-only local runner after restoring a sanitized baseline.
-- Promote to a CLI-generated migration only after isolated verification.
begin;
create or replace function public.is_current_user_admin()
returns boolean language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.is_admin is true and p.is_suspended is false
  );
$$;
revoke all on function public.is_current_user_admin() from public, anon;
grant execute on function public.is_current_user_admin() to authenticated;

alter policy "owners can read own mode snapshots" on public.profile_mode_snapshots
  using ((select auth.uid()) = user_id);
alter policy "owners can insert own mode snapshots" on public.profile_mode_snapshots
  with check ((select auth.uid()) = user_id);
alter policy "owners can update own mode snapshots" on public.profile_mode_snapshots
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "owners can delete own mode snapshots" on public.profile_mode_snapshots
  using ((select auth.uid()) = user_id);

-- Targeted FK candidates, not a blanket unused-index deletion.
create index if not exists infra_ad_orders_product_id_idx on public.ad_orders(product_id);
create index if not exists infra_admin_audit_actor_idx on public.admin_audit_log(actor_id);
create index if not exists infra_growth_order_user_idx on public.growth_order_context(user_id);
create index if not exists infra_phone_reveals_listing_idx on public.seller_phone_reveals(listing_id);
commit;
