-- Where visitors come from (WhatsApp, Facebook, email, Google...), and from which country, so the
-- owner can see which marketing channel actually works. Same privacy model as
-- daily_visitor_counts: counts per day, nothing that identifies a visitor. A visitor is counted
-- once per day (the "seen today" cookie in app/api/track-visit/route.ts), under the source of that
-- day's first page load.
create table if not exists visit_source_counts (
  day date not null,
  source text not null,
  campaign text not null default '',
  country text not null default '',
  visits integer not null default 0,
  primary key (day, source, campaign, country)
);

alter table visit_source_counts enable row level security;
-- No app-facing policy: written and read only with the service-role client.
revoke all on visit_source_counts from anon, authenticated;

create or replace function increment_visit_source(p_day date, p_source text, p_campaign text, p_country text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into visit_source_counts (day, source, campaign, country, visits)
  values (p_day, left(p_source, 40), left(coalesce(p_campaign, ''), 60), left(coalesce(p_country, ''), 2), 1)
  on conflict (day, source, campaign, country) do update set visits = visit_source_counts.visits + 1;
$$;

revoke execute on function increment_visit_source(date, text, text, text) from public, anon, authenticated;
grant execute on function increment_visit_source(date, text, text, text) to service_role;

-- The channel that first brought a member, saved once after they sign up (first source seen in
-- the last 30 days, from the visitor's own cookie). Not user-writable: no column grant is added,
-- so only the service-role client sets it.
alter table profiles add column if not exists signup_source text;
alter table profiles add column if not exists signup_campaign text;
