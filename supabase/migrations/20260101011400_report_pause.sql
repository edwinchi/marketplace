-- Scam protection: an ad pauses automatically after 3 reports from different accounts within
-- 7 days (lib/report-pause.ts). The seller's phone check is reset at the same time; confirming the
-- phone again by SMS code puts the ad back (app/settings/phone/verify-actions.ts), and an admin can
-- restore or remove it from /admin.
--
-- status = 'paused' needs no new policy: listing_read only shows status = 'active' to anyone
-- but the seller, so a paused ad disappears from browse, search and the ad page for buyers.

alter table listings add column if not exists paused_at timestamptz;

create index if not exists reports_listing_created_idx
  on reports (reported_listing_id, created_at)
  where reported_listing_id is not null;

-- Sellers can update listings.status themselves through the API (column grant from
-- 20260101008400, used by Relist / Remove). Without this, a seller could flip a paused ad straight
-- back to 'active'. From 'paused' a seller may only remove the ad; everything else goes through the
-- server with the service key, which this trigger lets through as before.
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
    if new.status = 'paused' then
      raise exception 'listing_paused' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'paused' and new.status is distinct from old.status and new.status <> 'deleted' then
      raise exception 'listing_paused' using errcode = 'P0001';
    end if;
    if new.status = 'paused' and old.status is distinct from 'paused' then
      raise exception 'listing_paused' using errcode = 'P0001';
    end if;
    new.paused_at := old.paused_at;
  end if;
  if new.expires_at is not null and new.expires_at > now() + interval '61 days' then
    new.expires_at := now() + interval '60 days';
  end if;
  return new;
end;
$$;
