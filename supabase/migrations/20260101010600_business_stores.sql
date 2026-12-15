-- Store addresses for business sellers (owner request 2026-12-15): shown on their ads as a
-- "Store address" block with shop photos, address, directions, opening hours and a map link.
-- Public information by design (it's a shop front); only the business itself can change it.
--
-- opening_hours: one entry per weekday, {"mon": {"open": "09:00", "close": "18:00"}, "sun": null}
-- (null or missing = closed). timezone: IANA name (set from the seller's browser) so "Open now"
-- is judged in the shop's own local time. photo_keys: paths in the public "listings" bucket under
-- the owner's own folder (<auth uid>/stores/<store id>/...), so the existing storage policies
-- (20260101001900) already cover upload and delete. The app allows at most 3 stores and 4 photos.

create table if not exists business_stores (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  sort_order integer not null default 0,
  region varchar(100),
  city varchar(100) not null,
  address varchar(300) not null,
  directions varchar(500),
  opening_hours jsonb not null default '{}'::jsonb,
  timezone varchar(60) not null default 'UTC',
  photo_keys text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists business_stores_profile_idx on business_stores (profile_id, sort_order);

alter table business_stores enable row level security;

drop policy if exists business_stores_public_read on business_stores;
create policy business_stores_public_read on business_stores for select using (true);

-- Only the business itself, and only while its account type is business.
drop policy if exists business_stores_owner_write on business_stores;
create policy business_stores_owner_write on business_stores for all
  using (profile_id = current_profile_id())
  with check (
    profile_id = current_profile_id()
    and exists (select 1 from profiles p where p.id = current_profile_id() and p.account_type = 'business')
  );

grant select on business_stores to anon, authenticated;
grant insert, update, delete on business_stores to authenticated;
