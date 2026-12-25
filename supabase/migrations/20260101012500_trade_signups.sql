-- Tradesperson sign-ups (owner, 2026-12-25): plumbers, carpenters, electricians, handymen and other
-- local trades who ask for a free MarketitNow listing through /list-your-service. Five short
-- questions tell the owner what they need and what they would pay for leads later.
--
-- Written only by the server action (service-role client) after a rate limit; read only by the
-- admin pages. The person gives consent to be contacted about their listing on the form itself.

create table if not exists public.trade_signups (
  id uuid primary key default gen_random_uuid(),
  situation text not null check (situation in ('solo', 'small_team', 'company', 'retiring')),
  outcome text not null check (outcome in ('more_calls', 'online_page', 'quiet_days', 'expats')),
  obstacle text not null check (obstacle in ('lead_costs', 'no_time', 'language_tech', 'word_of_mouth')),
  budget text not null check (budget in ('free', '25_50', '50_150', '150_plus')),
  notes text check (notes is null or length(notes) <= 1000),
  business_name text not null check (length(business_name) between 1 and 200),
  city text not null check (length(city) between 1 and 120),
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  trade text check (trade is null or length(trade) <= 80),
  phone text not null check (length(phone) between 6 and 40),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  partner_interest boolean not null default false,
  language text not null default 'en' check (language in ('en', 'nl', 'fr', 'ar', 'zh')),
  status text not null default 'new' check (status in ('new', 'contacted', 'listed', 'not_a_fit')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists trade_signups_status_idx on public.trade_signups (status, created_at desc);

alter table public.trade_signups enable row level security;
-- No policies: only the service role (server action and admin pages) can read or write. RLS with
-- no policies denies anon and authenticated requests.
revoke all on public.trade_signups from anon, authenticated;
