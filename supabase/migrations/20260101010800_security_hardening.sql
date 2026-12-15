-- Security audit 2026-12-15. Safe to run more than once.

-- 1. Upload limits enforced by Storage itself (the app checks the same: lib/upload-safety.ts).
--    Images only on the photo buckets (no SVG: it can carry script); PDF or image for the private
--    registration documents.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'],
    file_size_limit = 15728640 -- 15 MB
where id in ('listings', 'message-media');

update storage.buckets
set allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'],
    file_size_limit = 10485760 -- 10 MB
where id = 'business-docs';

-- 2. Server-only housekeeping function from 20260101010700: nobody else may call it.
revoke all on function prune_listing_events() from public, anon, authenticated;
grant execute on function prune_listing_events() to service_role;

-- 3. Similarity search: callers could ask for any number of rows. Capped at 100.
create or replace function match_listings_by_embedding(
  query_embedding vector(1024),
  filter_category_ids uuid[] default null,
  filter_city text default null,
  match_count int default 30
)
returns table (id uuid, similarity float)
language sql stable
security definer
set search_path = public
as $$
  select l.id, 1 - (l.title_embedding <=> query_embedding) as similarity
  from listings l
  left join locations loc on loc.id = l.location_id
  where l.status = 'active'
    and l.title_embedding is not null
    and (filter_category_ids is null or l.category_id = any(filter_category_ids))
    and (filter_city is null or loc.city ilike filter_city)
  order by l.title_embedding <=> query_embedding
  limit least(greatest(match_count, 1), 100);
$$;

create or replace function match_category_by_embedding(
  query_embedding vector(1024),
  match_count int default 1
)
returns table (id uuid, similarity float)
language sql stable
security definer
set search_path = public
as $$
  select c.id, 1 - (c.name_embedding <=> query_embedding) as similarity
  from categories c
  where c.is_active = true
    and c.allows_listings = true
    and c.name_embedding is not null
  order by c.name_embedding <=> query_embedding
  limit least(greatest(match_count, 1), 100);
$$;

-- 4. Privacy: profiles_public is readable by anyone, so it must not list every member's city and
--    country (20260101010700 added them). The shop page reads those server-side for the one
--    profile shown. A view can't drop columns with CREATE OR REPLACE, so it is recreated; without
--    CASCADE this stops safely if anything depends on the view.
drop view if exists profiles_public;
create view profiles_public as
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
  reviews_disabled
from profiles
where status is distinct from 'deleted';

grant select on profiles_public to anon, authenticated;

-- 5. Length limits as a backstop for the app's own checks (NOT VALID: existing rows are left
--    alone, every new or changed row is checked).
alter table messages drop constraint if exists messages_content_length;
alter table messages add constraint messages_content_length check (content is null or char_length(content) <= 5000) not valid;

alter table reviews drop constraint if exists reviews_comment_length;
alter table reviews add constraint reviews_comment_length check (comment is null or char_length(comment) <= 2000) not valid;

alter table ai_output_reports drop constraint if exists ai_output_reports_lengths;
alter table ai_output_reports add constraint ai_output_reports_lengths
  check (char_length(reason) <= 2000 and char_length(coalesce(extra_text, '')) <= 2000 and char_length(coalesce(title, '')) <= 300 and char_length(coalesce(description, '')) <= 10000) not valid;

alter table delivery_options drop constraint if exists delivery_options_lengths;
alter table delivery_options add constraint delivery_options_lengths check (char_length(name) <= 80 and char_length(region) <= 120);
