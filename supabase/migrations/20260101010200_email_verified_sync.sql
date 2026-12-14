-- profiles.email_verified drives the "Verified" seller badge (20260101010000), but it was only set
-- by on_auth_user_email_confirmed (20260101006600), which fires when email_confirmed_at changes
-- from null to a timestamp. Accounts confirmed at creation (Google sign-in, magic links, admin-made
-- users) and accounts confirmed before that trigger existed never got it: 13 of 18 confirmed users
-- on 2026-12-14. Referral bonuses are not re-granted here; only the flag is corrected.

-- 1. Backfill every account whose email is already confirmed.
update profiles p
   set email_verified = true
  from auth.users u
 where u.id = p.auth_user_id
   and u.email_confirmed_at is not null
   and p.email_verified = false;

-- 2. New profiles take the flag from their auth user at creation, so confirmed-at-signup accounts
--    are right from the start. The existing UPDATE trigger keeps covering later confirmations.
create or replace function profiles_set_email_verified()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from auth.users u where u.id = new.auth_user_id and u.email_confirmed_at is not null) then
    new.email_verified := true;
  end if;
  return new;
end;
$$;

revoke all on function profiles_set_email_verified() from public, anon, authenticated;

drop trigger if exists profiles_set_email_verified on profiles;
create trigger profiles_set_email_verified
  before insert on profiles
  for each row execute function profiles_set_email_verified();
