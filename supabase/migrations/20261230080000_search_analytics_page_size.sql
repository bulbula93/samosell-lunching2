-- Search analytics: compute result positions from the page size that was shown.
--
-- PR #300 (merged 2026-12-29 07:55:33 UTC) raised the catalog page size from 24
-- to 30, but record_search_interaction and get_search_analytics_summary_service
-- still computed absolute positions as (page - 1) * 24 + local position. From
-- page 2 on, clicks, favorites and chat starts were stored with too-low positions,
-- and the admin position table dropped first-page positions 25-30.
--
-- Each impression now stores the page size it was shown with, so the next page
-- size change cannot break positions again.

alter table public.search_impressions
  add column if not exists page_size smallint;

-- Impressions before the PR #300 merge were shown 24 per page, later ones 30.
-- No impression was recorded between that merge and the 30-per-page deploy.
update public.search_impressions
set page_size = case when created_at < timestamptz '2026-12-29 07:55:33+00' then 24 else 30 end
where page_size is null;

alter table public.search_impressions
  alter column page_size set default 30,
  alter column page_size set not null;

alter table public.search_impressions
  drop constraint if exists search_impressions_page_size_check;
alter table public.search_impressions
  add constraint search_impressions_page_size_check check (page_size between 1 and 100);

-- record_search_impression gains p_page_size. The old 7-argument version is
-- dropped so PostgREST does not see two candidates for the same named call.
-- Callers that do not send p_page_size yet keep working and get 30.
drop function if exists public.record_search_impression(uuid, text, jsonb, text, integer, integer, uuid[]);

create or replace function public.record_search_impression(
  p_search_id uuid,
  p_query text,
  p_filters jsonb default '{}'::jsonb,
  p_sort text default 'relevance',
  p_page integer default 1,
  p_result_count integer default 0,
  p_listing_ids uuid[] default '{}'::uuid[],
  p_page_size integer default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_query text;
  v_normalized_query text;
  v_filters jsonb;
  v_sort text;
  v_version text;
  v_assignment jsonb;
  v_experiment_id uuid;
  v_experiment_variant text;
begin
  if p_search_id is null then
    return false;
  end if;

  v_query := btrim(coalesce(p_query, ''));
  if char_length(v_query) < 1 or char_length(v_query) > 200 then
    return false;
  end if;

  v_normalized_query := lower(regexp_replace(v_query, '\s+', ' ', 'g'));
  v_filters := case
    when jsonb_typeof(coalesce(p_filters, '{}'::jsonb)) = 'object' then coalesce(p_filters, '{}'::jsonb)
    else '{}'::jsonb
  end;
  if octet_length(v_filters::text) > 8192 then
    return false;
  end if;

  v_sort := left(coalesce(nullif(btrim(p_sort), ''), 'relevance'), 32);

  if v_sort = 'relevance' then
    v_assignment := public.get_search_experiment_assignment(p_search_id);
    v_version := nullif(v_assignment->>'ranking_version', '');
    v_experiment_id := nullif(v_assignment->>'experiment_id', '')::uuid;
    if v_experiment_id is not null then
      v_experiment_variant := nullif(v_assignment->>'variant', '');
    end if;
  end if;

  if v_version is null then
    select c.version into v_version
    from public.search_ranking_config c
    where c.id = 1;
  end if;
  v_version := coalesce(v_version, 'phase10-v1');

  insert into public.search_impressions (
    id,
    user_id,
    query,
    normalized_query,
    filters,
    sort,
    page,
    result_count,
    shown_listing_ids,
    ranking_version,
    experiment_id,
    experiment_variant,
    page_size
  )
  values (
    p_search_id,
    auth.uid(),
    v_query,
    v_normalized_query,
    v_filters,
    v_sort,
    least(greatest(coalesce(p_page, 1), 1), 10000),
    greatest(coalesce(p_result_count, 0), 0),
    coalesce(p_listing_ids[1:100], '{}'::uuid[]),
    v_version,
    v_experiment_id,
    v_experiment_variant,
    least(greatest(coalesce(p_page_size, 30), 1), 100)
  )
  on conflict (id) do nothing;

  return true;
exception
  when others then
    return false;
end;
$$;

revoke all on function public.record_search_impression(uuid, text, jsonb, text, integer, integer, uuid[], integer) from public;
grant execute on function public.record_search_impression(uuid, text, jsonb, text, integer, integer, uuid[], integer) to anon, authenticated;

create or replace function public.record_search_interaction(
  p_search_id uuid,
  p_event_type text,
  p_listing_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_page integer;
  v_page_size integer;
  v_listing_ids uuid[];
  v_local_position integer;
  v_position integer;
begin
  if p_search_id is null or p_listing_id is null then
    return false;
  end if;
  if p_event_type not in ('click', 'favorite', 'chat_start') then
    return false;
  end if;

  select s.page, s.page_size, s.shown_listing_ids
    into v_page, v_page_size, v_listing_ids
  from public.search_impressions s
  where s.id = p_search_id
    and s.created_at >= now() - interval '7 days';

  if v_listing_ids is null then
    return false;
  end if;

  v_local_position := array_position(v_listing_ids, p_listing_id);
  if v_local_position is null then
    return false;
  end if;
  v_position := ((greatest(coalesce(v_page, 1), 1) - 1) * coalesce(v_page_size, 30)) + v_local_position;

  insert into public.search_interactions (
    search_id,
    user_id,
    listing_id,
    event_type,
    position
  )
  values (
    p_search_id,
    auth.uid(),
    p_listing_id,
    p_event_type,
    v_position
  )
  on conflict (search_id, event_type, listing_id) do nothing;

  return true;
exception
  when others then
    return false;
end;
$$;

revoke all on function public.record_search_interaction(uuid, text, uuid) from public;
grant execute on function public.record_search_interaction(uuid, text, uuid) to anon, authenticated;

create or replace function public.get_search_analytics_summary_service(p_actor_id uuid, p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_result jsonb;
  v_first_page_size integer;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = p_actor_id), false) then
    raise exception using errcode = 'P0001', message = 'admin_required';
  end if;

  -- position_metrics lists the positions of a full first page.
  select coalesce(max(s.page_size), 30)
    into v_first_page_size
  from public.search_impressions s
  where s.created_at >= now() - make_interval(days => v_days);

  with scoped as (
    select s.*
    from public.search_impressions s
    where s.created_at >= now() - make_interval(days => v_days)
  ),
  per_search as (
    select
      s.id,
      s.normalized_query,
      s.result_count,
      s.page,
      s.shown_listing_ids,
      count(i.id) filter (where i.event_type = 'click')::integer as clicks,
      count(i.id) filter (where i.event_type = 'favorite')::integer as favorites,
      count(i.id) filter (where i.event_type = 'chat_start')::integer as chat_starts
    from scoped s
    left join public.search_interactions i on i.search_id = s.id
    group by s.id, s.normalized_query, s.result_count, s.page, s.shown_listing_ids
  ),
  query_rollup as (
    select
      normalized_query as query,
      count(*)::integer as searches,
      round(avg(result_count)::numeric, 1) as avg_results,
      count(*) filter (where result_count = 0)::integer as zero_result_searches,
      sum(clicks)::integer as clicks,
      sum(favorites)::integer as favorites,
      sum(chat_starts)::integer as chat_starts,
      count(*) filter (where clicks > 0)::integer as clicked_searches
    from per_search
    group by normalized_query
  ),
  exposures as (
    select
      s.id as search_id,
      listing_id,
      (((s.page - 1) * s.page_size) + ordinality)::integer as position
    from scoped s
    cross join lateral unnest(s.shown_listing_ids) with ordinality as shown(listing_id, ordinality)
  ),
  position_rollup as (
    select
      e.position,
      count(*)::integer as impressions,
      count(i.id) filter (where i.event_type = 'click')::integer as clicks,
      count(i.id) filter (where i.event_type = 'favorite')::integer as favorites,
      count(i.id) filter (where i.event_type = 'chat_start')::integer as chat_starts
    from exposures e
    left join public.search_interactions i
      on i.search_id = e.search_id
      and i.listing_id = e.listing_id
    group by e.position
  )
  select jsonb_build_object(
    'days', v_days,
    'ranking_version', coalesce((select c.version from public.search_ranking_config c where c.id = 1), 'phase10-v1'),
    'searches', (select count(*) from per_search),
    'result_exposures', (select coalesce(sum(cardinality(shown_listing_ids)), 0) from per_search),
    'zero_result_searches', (select count(*) from per_search where result_count = 0),
    'zero_result_rate', (
      select case when count(*) = 0 then 0 else round((count(*) filter (where result_count = 0)::numeric / count(*)::numeric) * 100, 1) end
      from per_search
    ),
    'searches_with_click', (select count(*) from per_search where clicks > 0),
    'search_ctr', (
      select case when count(*) = 0 then 0 else round((count(*) filter (where clicks > 0)::numeric / count(*)::numeric) * 100, 1) end
      from per_search
    ),
    'result_click_rate', (
      select case
        when coalesce(sum(cardinality(shown_listing_ids)), 0) = 0 then 0
        else round((coalesce(sum(clicks), 0)::numeric / sum(cardinality(shown_listing_ids))::numeric) * 100, 2)
      end
      from per_search
    ),
    'favorites', (select coalesce(sum(favorites), 0) from per_search),
    'chat_starts', (select coalesce(sum(chat_starts), 0) from per_search),
    'favorite_rate', (
      select case when count(*) = 0 then 0 else round((coalesce(sum(favorites), 0)::numeric / count(*)::numeric) * 100, 2) end
      from per_search
    ),
    'chat_start_rate', (
      select case when count(*) = 0 then 0 else round((coalesce(sum(chat_starts), 0)::numeric / count(*)::numeric) * 100, 2) end
      from per_search
    ),
    'avg_clicked_position', (
      select coalesce(round(avg(i.position)::numeric, 1), 0)
      from public.search_interactions i
      join scoped s on s.id = i.search_id
      where i.event_type = 'click'
    ),
    'top_queries', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.searches desc, q.clicks desc, q.query)
      from (
        select
          query,
          searches,
          avg_results,
          zero_result_searches,
          clicks,
          favorites,
          chat_starts,
          case when searches = 0 then 0 else round((clicked_searches::numeric / searches::numeric) * 100, 1) end as search_ctr
        from query_rollup
        order by searches desc, clicks desc, query
        limit 20
      ) q
    ), '[]'::jsonb),
    'zero_result_queries', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.searches desc, q.query)
      from (
        select query, searches
        from query_rollup
        where zero_result_searches > 0
        order by zero_result_searches desc, searches desc, query
        limit 20
      ) q
    ), '[]'::jsonb),
    'high_intent_queries', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.chat_starts desc, q.favorites desc, q.clicks desc, q.query)
      from (
        select query, searches, clicks, favorites, chat_starts
        from query_rollup
        where favorites > 0 or chat_starts > 0
        order by chat_starts desc, favorites desc, clicks desc, query
        limit 20
      ) q
    ), '[]'::jsonb),
    'position_metrics', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'position', p.position,
          'impressions', p.impressions,
          'clicks', p.clicks,
          'favorites', p.favorites,
          'chat_starts', p.chat_starts,
          'ctr', case when p.impressions = 0 then 0 else round((p.clicks::numeric / p.impressions::numeric) * 100, 2) end
        )
        order by p.position
      )
      from position_rollup p
      where p.position <= v_first_page_size
    ), '[]'::jsonb)
  ) into v_result;

  return coalesce(v_result, '{}'::jsonb);
end;
$$;

revoke all on function public.get_search_analytics_summary_service(uuid, integer) from public, anon, authenticated;
grant execute on function public.get_search_analytics_summary_service(uuid, integer) to service_role;

-- Correct interactions already stored with the old 24-per-page offset.
update public.search_interactions i
set position = ((s.page - 1) * s.page_size) + array_position(s.shown_listing_ids, i.listing_id)
from public.search_impressions s
where s.id = i.search_id
  and array_position(s.shown_listing_ids, i.listing_id) is not null
  and i.position is distinct from ((s.page - 1) * s.page_size) + array_position(s.shown_listing_ids, i.listing_id);
