-- Profile mode snapshots: keep the hidden account type's data when a user switches
-- between "store" and "individual", so switching back restores it as it was.
--
-- public.profiles is publicly readable, so hidden data must NOT live there.
-- This table is readable and writable only by its owner (no anon access).
-- New table only; no changes to existing tables, views or policies.
-- Idempotent; safe to re-run.
-- Rollback: drop table if exists public.profile_mode_snapshots;

create table if not exists public.profile_mode_snapshots (
  user_id uuid not null references public.profiles (id) on delete cascade,
  mode text not null check (mode in ('individual', 'store')),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, mode)
);

alter table public.profile_mode_snapshots enable row level security;

revoke all on table public.profile_mode_snapshots from public, anon;
grant select, insert, update, delete on table public.profile_mode_snapshots to authenticated;

drop policy if exists "owners can read own mode snapshots" on public.profile_mode_snapshots;
create policy "owners can read own mode snapshots"
on public.profile_mode_snapshots
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "owners can insert own mode snapshots" on public.profile_mode_snapshots;
create policy "owners can insert own mode snapshots"
on public.profile_mode_snapshots
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "owners can update own mode snapshots" on public.profile_mode_snapshots;
create policy "owners can update own mode snapshots"
on public.profile_mode_snapshots
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "owners can delete own mode snapshots" on public.profile_mode_snapshots;
create policy "owners can delete own mode snapshots"
on public.profile_mode_snapshots
for delete
to authenticated
using (auth.uid() = user_id);
