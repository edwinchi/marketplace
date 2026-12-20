-- Bus trips page (marketitnow.net/travel, owner 2026-12-20): travellers pick a bus company from
-- the partner list and send a booking request to it on WhatsApp, pre-filled in the company's
-- own format. MarketitNow handles no seats, prices or payments.
--
-- 1. partner_leads.travel_listed: whether a transport company is shown on /travel (admin switch).
-- 2. travel_requests: one row per booking or parcel request sent through the page, so the admin
--    can tell each company how many travellers MarketitNow sent. No names or phone numbers:
--    those go only into the traveller's own WhatsApp message.

alter table public.partner_leads add column if not exists travel_listed boolean not null default true;

create table if not exists public.travel_requests (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.partner_leads(id) on delete set null,
  kind text not null default 'booking' check (kind in ('booking', 'parcel')),
  from_city text check (from_city is null or length(from_city) <= 80),
  to_city text check (to_city is null or length(to_city) <= 80),
  travel_date date,
  passengers smallint check (passengers is null or passengers between 1 and 60),
  service text check (service is null or service in ('vip', 'classic')),
  locale text,
  created_at timestamptz not null default now()
);

create index if not exists travel_requests_lead_idx on public.travel_requests (lead_id, created_at desc);

alter table public.travel_requests enable row level security;
-- No policies: only the service role (the /travel server action and admin pages) reads or writes.
revoke all on public.travel_requests from anon, authenticated;
