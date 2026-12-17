-- Optional garment measurements on listings, and each buyer's own sizes.
--
-- public.profiles is publicly readable, so a person's sizes do NOT live there:
-- user_size_preferences is readable and writable only by its owner.
-- Additive: one nullable column and one table. Idempotent; safe to re-run.
-- Rollback: alter table public.listings drop column if exists measurements;
--           drop table if exists public.user_size_preferences;
--           drop function if exists private.valid_listing_measurements(jsonb);
--           drop function if exists private.valid_size_preferences(text[]);

-- {"chest": 52, "length": 68.5}: known keys, numbers in centimetres.
create or replace function private.valid_listing_measurements(p_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when p_value is null then true
    when jsonb_typeof(p_value) <> 'object' or p_value = '{}'::jsonb then false
    else not exists (
      select 1 from jsonb_each(p_value) entry
      where entry.key not in ('chest', 'waist', 'hips', 'length', 'sleeve', 'inseam', 'insole')
         or case when jsonb_typeof(entry.value) = 'number'
                 then (entry.value)::numeric not between 1 and 300
                 else true end
    )
  end
$$;

create or replace function private.valid_size_preferences(p_value text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select cardinality(p_value) between 1 and 20
    and not exists (
      select 1 from unnest(p_value) size
      where size is null or size !~ '^(clothing|bottoms|shoes|kids|kids_shoes):[A-Z0-9]{1,6}$'
    )
$$;

-- Check constraints run as the writing role, so it needs EXECUTE on these two pure functions.
-- USAGE on the schema is not needed and stays revoked: they cannot be called directly.
revoke all on function private.valid_listing_measurements(jsonb) from public, anon;
revoke all on function private.valid_size_preferences(text[]) from public, anon;
grant execute on function private.valid_listing_measurements(jsonb) to authenticated, service_role;
grant execute on function private.valid_size_preferences(text[]) to authenticated, service_role;

alter table public.listings add column if not exists measurements jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'listings_measurements_check') then
    alter table public.listings
      add constraint listings_measurements_check check (private.valid_listing_measurements(measurements));
  end if;
end;
$$;

create table if not exists public.user_size_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  sizes text[] not null check (private.valid_size_preferences(sizes)),
  updated_at timestamptz not null default now()
);

alter table public.user_size_preferences enable row level security;
revoke all on table public.user_size_preferences from public, anon, authenticated;
grant select, insert, update, delete on table public.user_size_preferences to authenticated;

drop policy if exists "owners manage own sizes" on public.user_size_preferences;
create policy "owners manage own sizes"
on public.user_size_preferences for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
