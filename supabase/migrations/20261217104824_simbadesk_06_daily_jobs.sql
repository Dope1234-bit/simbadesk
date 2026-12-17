-- simbadesk_06_daily_jobs
-- SimbaDesk: daily billing check (00:05 Harare = 22:05 UTC) and clean-up of old rate-limit counters.
create extension if not exists pg_cron;

create or replace function public.cleanup_rate_limits() returns integer
language sql security definer set search_path = public, pg_temp as $$
  with d as (delete from public.rate_limit_hits where window_start < now() - interval '2 days' returning 1) select count(*)::int from d
$$;
revoke execute on function public.cleanup_rate_limits() from public, anon, authenticated;

do $$
begin
  begin perform cron.unschedule('simbadesk-billing-tick'); exception when others then null; end;
  begin perform cron.unschedule('simbadesk-cleanup'); exception when others then null; end;
  perform cron.schedule('simbadesk-billing-tick', '5 22 * * *', 'select public.billing_tick()');
  perform cron.schedule('simbadesk-cleanup', '17 3 * * *', 'select public.cleanup_rate_limits()');
end $$;
