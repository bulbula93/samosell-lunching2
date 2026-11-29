-- Push dispatch is event-driven: public.enqueue_notification_push() (AFTER INSERT
-- on public.notifications) inserts push_deliveries rows and immediately calls
-- public.request_push_dispatch(). The cron job only exists as a safety net for
-- retries (attempt_count < 5) and stale "processing" rows, so running it every
-- 5 minutes wrote ~288 cron.job_run_details rows per day for almost no work.
-- Keep it as a 30-minute fallback to save Disk IO on the free tier.
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'samosell-push-dispatch'
  limit 1;

  if v_job_id is null then
    perform cron.schedule(
      'samosell-push-dispatch',
      '*/30 * * * *',
      'select public.request_push_dispatch();'
    );
  else
    perform cron.alter_job(v_job_id, schedule := '*/30 * * * *');
  end if;
end;
$$;
