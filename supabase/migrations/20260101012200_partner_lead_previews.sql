-- Partner previews (owner, 2026-12-20): every lead gets a private, signed preview link showing the
-- page MarketitNow would publish for them. Nothing is public until the business itself clicks
-- "Yes, publish my page" (publish_consent_at) and the admin then publishes it (listing_id).

alter table public.partner_leads add column if not exists publish_consent_at timestamptz;
alter table public.partner_leads add column if not exists listing_id uuid references public.listings(id) on delete set null;
