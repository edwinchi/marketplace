-- Closing an ad with a reason. When a seller marks an ad sold we ask where: on MarketitNow or
-- somewhere else. Removing an ad records "not selling any more". This gives each seller a
-- "sold on MarketitNow" count and gives the admin a real sold-here vs sold-elsewhere figure.
--
-- Written only by the server (app/listings/actions.ts, the Stripe webhook) with the service key
-- after an ownership check, so there is deliberately no column grant to `authenticated` here.

alter table listings
  add column if not exists closed_reason text
    check (closed_reason in ('sold_here', 'sold_elsewhere', 'not_selling')),
  add column if not exists closed_at timestamptz;

create index if not exists listings_seller_sold_here_idx
  on listings (seller_id)
  where closed_reason = 'sold_here';

-- Ads already sold through Direct buy were sold here.
update listings l
set closed_reason = 'sold_here', closed_at = coalesce(l.closed_at, l.updated_at)
where l.status = 'sold'
  and l.closed_reason is null
  and exists (
    select 1 from orders o
    where o.listing_id = l.id
      and o.status in ('paid', 'item_shipped', 'completed', 'releasing', 'disputed')
  );
