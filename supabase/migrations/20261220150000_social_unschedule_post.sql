-- Lets an admin edit or cancel a social post that is already approved and waiting to be published.
-- social_publish_jobs is unique per (post, platform, mode), so a cancelled job would silently block the
-- next approval from queueing the post again. Jobs that were never attempted are therefore deleted; any
-- job a worker has touched stops the edit, because the post may already be public.
create or replace function public.social_unschedule_post(p_post_id uuid, p_version integer, p_cancel boolean default false)
returns integer
language plpgsql
set search_path = ''
as $$
declare p record;
begin
  -- Same lock order as the publishing worker (jobs, then post).
  perform 1 from public.social_publish_jobs where post_id = p_post_id order by id for update;
  select * into p from public.social_posts where id = p_post_id for update;
  if not found then raise exception 'post_not_found' using errcode = 'P0001'; end if;
  if p.version <> p_version then raise exception 'stale_version' using errcode = 'P0001'; end if;
  if p.status in ('publishing', 'published', 'partially_published', 'failed')
    or exists (select 1 from public.social_publish_jobs j where j.post_id = p.id
               and (j.status <> 'queued' or j.attempt > 0 or j.external_container_id is not null or j.external_post_id is not null)) then
    raise exception 'post_already_publishing' using errcode = 'P0001';
  end if;
  if p.status not in ('draft', 'qa_failed', 'ready_for_review', 'approved', 'scheduled') then
    raise exception 'post_not_editable' using errcode = 'P0001';
  end if;

  delete from public.social_publish_jobs where post_id = p.id;
  update public.social_approvals set status = 'expired'
   where post_id = p.id and post_version = p.version and status in ('pending', 'approved');
  -- A new version is required: the approval of the old one is already used.
  update public.social_posts
     set version = p.version + 1, quality_passed = false, quality_report = '{}'::jsonb,
         status = case when p_cancel then 'cancelled' else 'draft' end
   where id = p.id;
  return p.version + 1;
end $$;
revoke all on function public.social_unschedule_post(uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.social_unschedule_post(uuid, integer, boolean) to service_role;
