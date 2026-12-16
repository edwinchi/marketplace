-- Protected payment (Direct Buy): the buyer's money is held until the deal is done.
--
-- Until now Direct Buy used a Stripe destination charge, which paid the seller the moment the
-- buyer paid (AGENTS.md section 6). From this migration on the charge stays in the platform's
-- Stripe balance and is transferred to the seller (Stripe "separate charges and transfers",
-- transfer_group = order id) when one of these happens:
--   * the buyer confirms they received the item           -> status 'completed'
--   * release_due_at passes with no problem reported      -> status 'completed' (daily cron)
--   * an admin settles a reported problem for the seller  -> status 'completed'
-- The buyer is refunded in full instead when:
--   * the seller doesn't ship / hand over within the SLA  -> status 'refunded' (daily cron)
--   * an admin settles a reported problem for the buyer   -> status 'refunded'
--
-- Order lifecycle (orders.status has no CHECK constraint, app-level values):
--   pending_payment -> paid -> item_shipped -> completed
--                          \-> refunded     \-> disputed -> completed | refunded
-- 'releasing' / 'refunding' are short claim states held while the Stripe call runs, so two
-- requests (buyer click + cron) can never pay out or refund the same order twice.
--
-- No existing orders are affected: there were 0 orders when this was written.

alter table orders
  add column if not exists stripe_charge_id text,
  add column if not exists release_due_at timestamptz,
  add column if not exists released_at timestamptz,
  add column if not exists stripe_transfer_id text,
  add column if not exists disputed_at timestamptz,
  add column if not exists dispute_reason text,
  add column if not exists resolved_at timestamptz,
  add column if not exists resolution text;

create index if not exists orders_release_due_idx on orders (release_due_at) where status = 'item_shipped';
create index if not exists orders_disputed_idx on orders (disputed_at) where status = 'disputed';

-- Same RPC as 20260101007400, plus the release date: 2 days after a pickup is handed over,
-- 7 days after a parcel is shipped (time for it to arrive and be checked). The buyer can confirm
-- earlier, or report a problem before then, which stops the automatic release.
create or replace function mark_order_shipped(p_order_id uuid, p_carrier text default null, p_tracking_number text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller_id uuid;
  v_buyer_id uuid;
  v_listing_id uuid;
  v_status varchar(30);
  v_method varchar(30);
  v_shipment_id uuid;
begin
  select seller_id, buyer_id, listing_id, status, shipping_method into v_seller_id, v_buyer_id, v_listing_id, v_status, v_method
  from orders where id = p_order_id for update;

  if v_seller_id is null then
    raise exception 'Order not found';
  end if;
  if v_seller_id != current_profile_id() then
    raise exception 'Only the seller can mark this order as shipped';
  end if;
  if v_status != 'paid' then
    raise exception 'Order must be paid before it can be marked as shipped';
  end if;

  select id into v_shipment_id from shipments where order_id = p_order_id;
  if v_shipment_id is null then
    insert into shipments(order_id, carrier, tracking_number, status, shipped_at)
    values (p_order_id, nullif(p_carrier, ''), nullif(p_tracking_number, ''), 'shipped', now());
  else
    update shipments set carrier = nullif(p_carrier, ''), tracking_number = nullif(p_tracking_number, ''), status = 'shipped', shipped_at = now()
    where id = v_shipment_id;
  end if;

  update orders
  set status = 'item_shipped',
      release_due_at = now() + case when v_method = 'pickup' then interval '2 days' else interval '7 days' end
  where id = p_order_id;

  insert into notifications(profile_id, notification_type, title, body, payload)
  values (
    v_buyer_id,
    'order_shipped',
    case when v_method = 'pickup' then 'The seller marked your order as handed over' else 'Your order has shipped' end,
    case when p_carrier is not null or p_tracking_number is not null
      then trim(concat(nullif(p_carrier, ''), case when p_tracking_number is not null then ' · ' || p_tracking_number else '' end))
      else null end,
    jsonb_build_object('order_id', p_order_id, 'listing_id', v_listing_id)
  );
end;
$$;
