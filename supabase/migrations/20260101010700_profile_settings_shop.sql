-- Profile & settings upgrade (owner request 2026-12-15): profile photo, company details, chats and
-- feedback switches, delivery options, store name / map link / registration document, and a
-- per-day event log for the Performance chart. Safe to run more than once.

-- 1. Profile fields --------------------------------------------------------------------------
alter table profiles
  add column if not exists avatar_path text,
  add column if not exists business_name varchar(80),
  add column if not exists business_about varchar(1000),
  add column if not exists chats_disabled boolean not null default false,
  add column if not exists reviews_disabled boolean not null default false;

-- Users may change these themselves (column-level grant, 20260101008800 pattern).
grant update (avatar_path, business_name, business_about, chats_disabled, reviews_disabled, preferred_city, country_code, preferred_language)
  on profiles to authenticated;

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
  (whatsapp_enabled and coalesce(phone_number ~ '^\s*(\+|00)', false)) as whatsapp_enabled,
  avatar_path,
  business_name,
  business_about,
  chats_disabled,
  reviews_disabled,
  preferred_city,
  country_code
from profiles;

grant select on profiles_public to anon, authenticated;

-- 2. "Disable chats" / "Disable feedback", enforced in the database ----------------------------
create or replace function block_conversation_when_chats_disabled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from listings l join profiles p on p.id = l.seller_id
    where l.id = new.listing_id and p.chats_disabled
  ) then
    raise exception 'chats_disabled' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists conversations_chats_disabled on conversations;
create trigger conversations_chats_disabled before insert on conversations
  for each row execute function block_conversation_when_chats_disabled();

create or replace function block_review_when_disabled()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.reviewee_profile_id and reviews_disabled) then
    raise exception 'reviews_disabled' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists reviews_disabled_check on reviews;
create trigger reviews_disabled_check before insert on reviews
  for each row execute function block_review_when_disabled();

-- 3. Stores: name, Google Maps link, registration document (CAC / KVK / ...) --------------------
alter table business_stores
  add column if not exists name varchar(80),
  add column if not exists maps_url varchar(500),
  add column if not exists registration_doc_path text;

-- Registration documents are private: own folder only (<auth uid>/...), never public. Staff
-- read them with the service role.
insert into storage.buckets (id, name, public)
values ('business-docs', 'business-docs', false)
on conflict (id) do nothing;

drop policy if exists business_docs_owner_select on storage.objects;
create policy business_docs_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'business-docs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists business_docs_owner_insert on storage.objects;
create policy business_docs_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'business-docs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists business_docs_owner_delete on storage.objects;
create policy business_docs_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'business-docs' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4. Delivery options ------------------------------------------------------------------------
create table if not exists delivery_options (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  name varchar(80) not null,
  region varchar(120) not null,
  days_from smallint check (days_from between 0 and 90),
  days_to smallint check (days_to between 0 and 90),
  fee_type varchar(10) not null default 'free' check (fee_type in ('free', 'fixed', 'varies')),
  fee_minor integer check (fee_minor >= 0),
  currency_code varchar(3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists delivery_options_profile_idx on delivery_options (profile_id, created_at);

alter table delivery_options enable row level security;

drop policy if exists delivery_options_public_read on delivery_options;
create policy delivery_options_public_read on delivery_options for select using (true);
drop policy if exists delivery_options_owner_write on delivery_options;
create policy delivery_options_owner_write on delivery_options for all
  using (profile_id = current_profile_id())
  with check (profile_id = current_profile_id());

grant select on delivery_options to anon, authenticated;
grant insert, update, delete on delivery_options to authenticated;

-- 5. Listing events for the Performance chart --------------------------------------------------
-- Written only by the server (service role). viewer_key is a salted, per-day hash of the visitor
-- (never an IP or user id in clear), used only to count unique visitors per day.
create table if not exists listing_events (
  id bigint generated always as identity primary key,
  listing_id uuid not null references listings(id) on delete cascade,
  seller_profile_id uuid not null references profiles(id) on delete cascade,
  kind varchar(20) not null check (kind in ('view', 'phone_reveal')),
  viewer_key varchar(64),
  created_at timestamptz not null default now()
);

create index if not exists listing_events_seller_idx on listing_events (seller_profile_id, created_at);

alter table listing_events enable row level security;
-- No policies: only the service role reads and writes.

-- Keep it lean: events older than 400 days are not needed for the 12-month chart.
create or replace function prune_listing_events() returns void language sql security definer set search_path = public as $$
  delete from listing_events where created_at < now() - interval '400 days';
$$;
