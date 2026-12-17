-- Invite reward (owner decision 2026-12-17): instead of extra AI uses (AI photo drafts are free
-- every day now), both people get one free 7-day boost when the invited friend's first ad goes
-- live. The friend must have confirmed their email; once SMS codes are switched on, also require
-- profiles.phone_verified in grant_referral_boost below. The existing cap of
-- referral_bonus_max_per_referrer rewarded invites per person still applies.
--
-- A boost credit is spent from My listings on any of the seller's own live ads (use_boost_credit):
-- the ad gets the Plus placement (boost_rank 1) until boost_until, and an hourly job ends it.
-- Everything here is written by the server with the service key only.

alter table profiles
  add column if not exists boost_credits integer not null default 0 check (boost_credits >= 0),
  add column if not exists referral_rewarded_at timestamptz;

alter table listings add column if not exists boost_until timestamptz;

insert into numeric_settings (key, value) values ('referral_boost_days', 7) on conflict (key) do nothing;

-- Email confirmation now only records that the email is confirmed: the AI-uses bonus is gone.
create or replace function handle_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update profiles set email_verified = true where auth_user_id = new.id;
  return new;
end;
$$;

-- Grants the reward once per invited friend. Returns the referrer's id when it granted, else null.
create or replace function grant_referral_boost(p_profile uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_referrer uuid;
  v_cap integer;
  v_rewarded integer;
begin
  select referred_by_profile_id into v_referrer
  from profiles
  where id = p_profile and referral_rewarded_at is null and email_verified = true
  for update;
  if v_referrer is null then
    return null;
  end if;

  select value into v_cap from numeric_settings where key = 'referral_bonus_max_per_referrer';
  select count(*) into v_rewarded from profiles where referred_by_profile_id = v_referrer and referral_rewarded_at is not null;
  if v_rewarded >= coalesce(v_cap, 20) then
    -- Mark it, so this friend isn't checked again on every new ad.
    update profiles set referral_rewarded_at = now() where id = p_profile;
    return null;
  end if;

  update profiles set boost_credits = boost_credits + 1, referral_rewarded_at = now() where id = p_profile;
  update profiles set boost_credits = boost_credits + 1 where id = v_referrer;
  return v_referrer;
end;
$$;

-- Spends one credit on one of the seller's own live, not-yet-boosted ads.
create or replace function use_boost_credit(p_listing uuid, p_profile uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days integer;
  v_until timestamptz;
begin
  update profiles set boost_credits = boost_credits - 1 where id = p_profile and boost_credits > 0;
  if not found then
    return null;
  end if;
  select value into v_days from numeric_settings where key = 'referral_boost_days';
  v_until := now() + make_interval(days => coalesce(v_days, 7));
  update listings set boost_rank = 1, boost_until = v_until
  where id = p_listing and seller_id = p_profile and status = 'active' and boost_rank = 0;
  if not found then
    -- Not their ad, not live, or already boosted: give the credit back.
    update profiles set boost_credits = boost_credits + 1 where id = p_profile;
    return null;
  end if;
  return v_until;
end;
$$;

-- Ends free boosts on time. A paid Plus/Premium clears boost_until, so it is never ended here.
create or replace function expire_reward_boosts()
returns void
language sql
security definer
set search_path = public
as $$
  update listings set boost_rank = 0, boost_until = null where boost_until is not null and boost_until < now();
$$;

revoke all on function grant_referral_boost(uuid) from public, anon, authenticated;
revoke all on function use_boost_credit(uuid, uuid) from public, anon, authenticated;
revoke all on function expire_reward_boosts() from public, anon, authenticated;
grant execute on function grant_referral_boost(uuid) to service_role;
grant execute on function use_boost_credit(uuid, uuid) to service_role;

select cron.schedule('expire-reward-boosts', '7 * * * *', $$select expire_reward_boosts();$$);
