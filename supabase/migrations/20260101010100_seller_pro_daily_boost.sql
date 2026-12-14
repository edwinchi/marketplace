-- Seller Pro daily boost: every active Seller Pro member with 5 or more active ads gets one of them
-- moved back to the top of the newest-first feeds once a day, taking turns (always the ad that has
-- waited longest), so over a week all their ads get their moment. Same mechanism as the paid
-- one-off bump (20260101007500): a bump is just published_at = now(), which every feed already
-- sorts by, and the same 24-hour minimum between bumps of one ad applies.
--
-- Runs as postgres via pg_cron, never from a user session, so a seller can't trigger it for
-- themselves. Returns how many ads it moved, for the cron log.
create or replace function seller_pro_daily_boost()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer := 0;
  r record;
begin
  for r in
    select distinct on (l.seller_id) l.id
    from listings l
    join profiles p on p.id = l.seller_id
    where p.ai_subscription_status = 'active'
      and p.status = 'active'
      and l.status = 'active'
      and l.published_at < now() - interval '24 hours'
      and (select count(*) from listings x where x.seller_id = l.seller_id and x.status = 'active') >= 5
    order by l.seller_id, l.published_at asc
  loop
    update listings set published_at = now() where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function seller_pro_daily_boost() from public, anon, authenticated;
grant execute on function seller_pro_daily_boost() to service_role;

-- 07:00 UTC daily: 08:00 in Lagos/Douala/Yaoundé, 08:00 CET in Amsterdam in winter.
select cron.unschedule('seller-pro-daily-boost') where exists (select 1 from cron.job where jobname = 'seller-pro-daily-boost');
select cron.schedule('seller-pro-daily-boost', '0 7 * * *', $$select seller_pro_daily_boost();$$);
