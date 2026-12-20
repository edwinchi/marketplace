-- Outreach & partner CRM (owner, 2026-12-20): businesses MarketitNow invites to list their
-- services (couriers, bus companies, schools...). Admin-only: read and written by the admin pages
-- under /admin/partners with the service-role client, never by users.
--
-- Rules the app keeps (app/admin/partners): only an organisation's own published address
-- (source_url says where it was found), one email per click, at most 20 a day, a working opt-out
-- link in every email, and never anything again to an opted-out lead.

create table if not exists public.partner_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  category text not null default 'transport_courier',
  country text not null default 'CM' check (country ~ '^[A-Z]{2}$'),
  cities text[] not null default '{}',
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  whatsapp_phone text check (whatsapp_phone is null or whatsapp_phone ~ '^[0-9]{8,15}$'), -- digits only, with country code, e.g. 237673000800
  language text not null default 'en' check (language in ('en', 'fr')),
  status text not null default 'new' check (status in ('new', 'emailed', 'whatsapp_sent', 'replied', 'onboarded', 'opted_out')),
  source_url text, -- where the contact details were published
  notes text,
  emails_sent integer not null default 0,
  last_contacted_at timestamptz, -- last email or WhatsApp
  last_emailed_at timestamptz, -- the daily email limit counts these
  opted_out_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One lead per email address, so an agency is never messaged twice under two entries.
create unique index if not exists partner_leads_email_key on public.partner_leads (lower(email)) where email is not null;
create index if not exists partner_leads_last_emailed_idx on public.partner_leads (last_emailed_at);
create index if not exists partner_leads_status_idx on public.partner_leads (status, created_at desc);

alter table public.partner_leads enable row level security;
-- No policies: only the service role (admin pages) can read or write. RLS with no policies denies
-- anon and authenticated requests.
revoke all on public.partner_leads from anon, authenticated;
