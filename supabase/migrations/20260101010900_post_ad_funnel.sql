-- Post-an-ad funnel for the admin dashboard: how many people open "Sell now" (start), reach the
-- details step (details) and publish (done). One row per person, per step, per day. viewer_key is
-- a salted, per-day hash (lib/listing-events.ts viewerKey) -- never a user id, email or IP in
-- clear -- so the same person can't be followed across days. Written and read only by the server
-- (service role): RLS on, no policies, no grants to anon/authenticated.
create table if not exists post_ad_funnel (
  day date not null default ((now() at time zone 'utc')::date),
  step varchar(10) not null check (step in ('start', 'details', 'done')),
  viewer_key varchar(64) not null,
  created_at timestamptz not null default now(),
  primary key (day, step, viewer_key)
);

alter table post_ad_funnel enable row level security;
revoke all on post_ad_funnel from anon, authenticated;
