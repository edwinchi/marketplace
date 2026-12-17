-- Sellers can reply to feedback they received, once, publicly, under the review.
--
-- Feedback itself stays permanent: there is still no delete or update policy on reviews for
-- anyone, so a seller can answer a bad review but never hide it. The reply is written by the
-- server (app/experiences/reply-actions.ts) with the service key, only by the person reviewed and
-- only while no reply exists yet, so there is deliberately no column grant to `authenticated`.

alter table reviews
  add column if not exists seller_reply text,
  add column if not exists seller_reply_at timestamptz;

alter table reviews drop constraint if exists reviews_seller_reply_length;
alter table reviews add constraint reviews_seller_reply_length
  check (seller_reply is null or char_length(seller_reply) between 2 and 1000);
