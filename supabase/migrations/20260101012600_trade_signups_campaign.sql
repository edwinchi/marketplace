-- Which ad campaign a tradesperson sign-up came from (owner, 2026-12-25): the utm_campaign of the link they arrived
-- with (e.g. "vakmensen-nl" from the Dutch Meta ads), so the owner can see what each campaign brings in.
alter table public.trade_signups
  add column if not exists campaign text check (campaign is null or campaign ~ '^[A-Za-z0-9_-]{1,60}$');
