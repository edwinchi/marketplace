-- Checks before an ad goes live (AI roadmap phase 2, owner decisions 2026-12-17,
-- docs/AI-ROADMAP.md). Run by the server on every new or edited ad (lib/listing-checks.ts):
--   * price far below the normal price of similar ads,
--   * a photo that is also used in another seller's ad,
--   * payment lures in the text (crypto, gift cards, money transfer, pay before seeing it),
--   * a stock photo, as spotted by the AI photo draft.
-- Unverified sellers' ads with a serious signal are held ('held') until an admin approves them
-- or the seller confirms their phone by SMS code; otherwise the ad goes live and is only flagged
-- for an admin. All written with the service key; sellers have no grant on these columns.

-- Photo fingerprint (64-bit difference hash) to find the same photo in another seller's ad.
alter table listing_media add column if not exists phash bigint;

alter table listings
  add column if not exists check_reasons text[] not null default '{}',
  add column if not exists price_check text check (price_check in ('below_average'));

-- Ids of other sellers' ads with a photo within p_max_distance bits of one of this ad's photos.
-- Compared inside the database: 64-bit fingerprints lose precision as JSON numbers. A plain scan,
-- fine at today's size; revisit (bands or a BK-tree) when media reaches the hundreds of thousands.
create or replace function find_reused_photos(p_listing uuid, p_max_distance integer default 6)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct other.listing_id
  from listing_media mine
  join listings me on me.id = mine.listing_id
  join listing_media other on other.phash is not null and other.listing_id <> mine.listing_id
  join listings l on l.id = other.listing_id
  where mine.listing_id = p_listing
    and mine.phash is not null
    and l.seller_id <> me.seller_id
    and l.status in ('active', 'paused', 'held', 'sold', 'expired')
    and bit_count((mine.phash # other.phash)::bit(64)) <= p_max_distance;
$$;

revoke all on function find_reused_photos(uuid, integer) from public, anon, authenticated;
grant execute on function find_reused_photos(uuid, integer) to service_role;

-- A held ad, like a paused one (20260101011400), can't be put back by the seller through the API:
-- from 'held' or 'paused' a seller may only remove the ad.
create or replace function listings_user_write_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.published_at := case when new.status = 'active' then now() else null end;
    if new.status in ('paused', 'held') then
      raise exception 'listing_on_hold' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if old.status in ('paused', 'held') and new.status is distinct from old.status and new.status <> 'deleted' then
      raise exception 'listing_on_hold' using errcode = 'P0001';
    end if;
    if new.status in ('paused', 'held') and old.status is distinct from new.status then
      raise exception 'listing_on_hold' using errcode = 'P0001';
    end if;
    new.paused_at := old.paused_at;
  end if;
  if new.expires_at is not null and new.expires_at > now() + interval '61 days' then
    new.expires_at := now() + interval '60 days';
  end if;
  return new;
end;
$$;
