-- A new or changed username must not differ from someone else's only by
-- letter case ("Melo" vs "melo"), so nobody can pose as a trusted seller.
-- Existing usernames are not changed: production already has a few such
-- pairs, which is why this is a trigger and not a unique index on lower().
-- A profile keeps saving while its username stays the same apart from case.
create or replace function public.enforce_username_case_insensitive_unique()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := lower(btrim(new.username));
begin
  if v_key is null or v_key = '' then
    return new;
  end if;

  -- Two signups with "Melo" and "melo" at the same moment must not both pass.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('profiles.username:' || v_key));

  if exists (
    select 1 from public.profiles p
    where lower(btrim(p.username)) = v_key
      and p.id <> new.id
  ) then
    raise exception using
      errcode = '23505',
      message = 'duplicate key value violates unique constraint "profiles_username_case_insensitive"',
      detail = 'username_taken_case_insensitive';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_username_case_insensitive_unique() from public, anon, authenticated;

create index if not exists profiles_username_lower_idx
  on public.profiles (lower(btrim(username)));

drop trigger if exists enforce_username_case_insensitive_insert on public.profiles;
create trigger enforce_username_case_insensitive_insert
before insert on public.profiles
for each row
when (new.username is not null)
execute function public.enforce_username_case_insensitive_unique();

drop trigger if exists enforce_username_case_insensitive_update on public.profiles;
create trigger enforce_username_case_insensitive_update
before update of username on public.profiles
for each row
when (
  new.username is not null
  and lower(btrim(new.username)) is distinct from lower(btrim(old.username))
)
execute function public.enforce_username_case_insensitive_unique();
