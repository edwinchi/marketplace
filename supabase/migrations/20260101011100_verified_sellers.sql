-- Verified sellers: "Verified" now means something checked, not just a confirmed email address.
-- A seller is verified when either
--   * their phone number was confirmed with a code sent by SMS (profiles.phone_verified, set only
--     by the server after the SMS provider approves the code: users have no UPDATE grant on it), or
--   * Stripe checked their ID and bank details for payouts (stripe_connect_charges_enabled).
-- The ad page badge, the "Verified" tag on ad cards and the "Verified sellers only" filter all use
-- profiles_public.verified.

-- 1. A changed (or removed) phone number is no longer verified.
create or replace function reset_phone_verified() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.phone_number is distinct from old.phone_number then
    new.phone_verified := false;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_reset_phone_verified on profiles;
create trigger profiles_reset_phone_verified
  before update of phone_number on profiles
  for each row execute function reset_phone_verified();

-- 2. Codes sent, for the per-account daily limit (SMS costs money and is a fraud target). Server
--    only: RLS on, no policies, no grants to anon/authenticated.
create table if not exists phone_verification_sends (
  id bigint generated always as identity primary key,
  profile_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists phone_verification_sends_profile_idx on phone_verification_sends (profile_id, created_at desc);
alter table phone_verification_sends enable row level security;
revoke all on phone_verification_sends from anon, authenticated;

-- 3. profiles_public gains `verified`. Same definition as 20260101010800 plus the new column; a
--    view can only gain columns at the end with CREATE OR REPLACE, which is what this does.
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
  (whatsapp_enabled and coalesce(phone_number ~ '^\s*(\+|00)', false)) as whatsapp_enabled,
  avatar_path,
  business_name,
  business_about,
  chats_disabled,
  reviews_disabled,
  (phone_verified or coalesce(stripe_connect_charges_enabled, false)) as verified
from profiles
where status is distinct from 'deleted';

grant select on profiles_public to anon, authenticated;
