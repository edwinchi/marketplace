-- Seller trust signals on every ad: a "Verified" badge (email, later also phone), a coarse
-- "last seen", and an opt-in WhatsApp button. Reply time already exists (20260101009200).
--
-- Privacy: last_seen_at itself never leaves the database. profiles_public only exposes a coarse
-- bucket (today / week / month / nothing), so nobody can track when exactly a user is online.
-- whatsapp_enabled is only true in the view when the seller opted in AND has an international
-- number (+... or 00...); the number itself still only leaves the server through
-- app/listings/phone-actions.ts (signed-in, rate-limited, one listing's seller per click).

alter table profiles
  add column if not exists last_seen_at timestamptz,
  add column if not exists whatsapp_enabled boolean not null default false;

-- Users may switch their own WhatsApp button on/off (column-level grant, 20260101008800 pattern).
-- last_seen_at is written only by the server (service role, lib/supabase/profile.ts), never by users.
grant update (whatsapp_enabled) on profiles to authenticated;

-- New columns appended at the end, so CREATE OR REPLACE keeps every existing select working.
create or replace view profiles_public as
select
  id,
  username,
  display_name,
  account_type,
  created_at,
  website_url,
  stripe_connect_charges_enabled,
  null::varchar as phone_number,
  business_subscription_status,
  email_verified,
  phone_verified,
  case
    when last_seen_at > now() - interval '1 day' then 'today'
    when last_seen_at > now() - interval '7 days' then 'week'
    when last_seen_at > now() - interval '30 days' then 'month'
  end::varchar as last_seen,
  (whatsapp_enabled and coalesce(phone_number ~ '^\s*(\+|00)', false)) as whatsapp_enabled
from profiles;

grant select on profiles_public to anon, authenticated;
