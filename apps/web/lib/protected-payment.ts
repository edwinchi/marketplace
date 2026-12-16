import { createTranslator } from "next-intl";
import { getStripe } from "@/lib/stripe";
import { createServiceClient } from "@/lib/supabase/service";
import { formatPrice, toStripeAmount } from "@/lib/money";
import { SUPPORTED_LOCALES, type Locale } from "@/i18n/request";

// Protected payment (supabase/migrations/20260101011000_protected_payment.sql): the buyer's
// payment stays in the platform's Stripe balance until the deal is done, then the item price is
// transferred to the seller's connected account -- or the buyer is refunded in full. These two
// functions are the only places that move held money. Each first "claims" the order with a
// conditional status update (paid/item_shipped/disputed -> releasing/refunding), so a buyer's
// click, the daily cron and an admin can never pay out or refund the same order twice; the
// Stripe idempotency keys guard the same thing on Stripe's side.

type Service = ReturnType<typeof createServiceClient>;
export type MoneyOutcome = { ok: true } | { ok: false; error: string };

// Statuses from which held money may still move.
export const HELD_STATUSES = ["paid", "item_shipped", "disputed"] as const;

// Notifies one user in their own language (profiles.preferred_language), not the language of
// whoever triggered the change -- same approach as respondToOffer.
export async function notifyOrderParty(
  service: Service,
  profileId: string,
  type: string,
  key: "notifyReleasedSeller" | "notifyReleasedBuyer" | "notifyRefundedBuyer" | "notifyRefundedSeller" | "notifyDisputeSeller" | "notifyPaidSeller",
  values: { amount: string; title: string },
  payload: Record<string, string>,
) {
  const { data: who } = await service.from("profiles").select("preferred_language").eq("id", profileId).maybeSingle();
  const locale = SUPPORTED_LOCALES.includes(who?.preferred_language as Locale) ? (who!.preferred_language as Locale) : "en";
  const messages = (await import(`@/messages/${locale}.json`)).default;
  const t = createTranslator({ locale, messages, namespace: "Orders" });
  const title = values.title.length > 80 ? `${values.title.slice(0, 79)}…` : values.title;
  await service.from("notifications").insert({
    profile_id: profileId,
    notification_type: type,
    title: t(key, { amount: values.amount, title }).slice(0, 200),
    payload,
  });
}

async function loadOrder(service: Service, orderId: string) {
  const { data } = await service
    .from("orders")
    .select("id, status, buyer_id, seller_id, listing_id, subtotal_minor, total_minor, currency_code, stripe_charge_id, listings(title)")
    .eq("id", orderId)
    .maybeSingle();
  return data;
}

function listingTitle(order: { listings: { title: string } | { title: string }[] | null }): string {
  const l = Array.isArray(order.listings) ? order.listings[0] : order.listings;
  return l?.title ?? "";
}

// The seller's share in the currency the platform balance actually received. Usually that's the
// charge currency and the share is exactly the item price; when Stripe converted the charge into
// the platform's settlement currency, the share is the same fraction of what was settled.
async function sellerShare(chargeId: string, order: { subtotal_minor: number; total_minor: number; currency_code: string }) {
  const stripe = getStripe()!;
  const charge = await stripe.charges.retrieve(chargeId, { expand: ["balance_transaction"] });
  const bt = charge.balance_transaction;
  if (!bt || typeof bt === "string") throw new Error("Charge has no settled balance transaction yet");
  if (bt.currency.toUpperCase() === order.currency_code.toUpperCase()) {
    return { amount: Math.min(bt.amount, toStripeAmount(order.subtotal_minor, order.currency_code)), currency: bt.currency };
  }
  return { amount: Math.floor((bt.amount * order.subtotal_minor) / order.total_minor), currency: bt.currency };
}

// Pays the held item price to the seller. `from` limits which statuses may be released: the buyer
// and the cron may only release undisputed orders; an admin may also settle a disputed one.
export async function releaseOrder(orderId: string, from: readonly string[], resolution: string): Promise<MoneyOutcome> {
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Payments are not configured." };
  const service = createServiceClient();
  const order = await loadOrder(service, orderId);
  if (!order || !from.includes(order.status)) return { ok: false, error: "This order can't be released." };
  if (!order.stripe_charge_id) return { ok: false, error: "The payment for this order hasn't settled yet." };

  const { data: seller } = await service.from("profiles").select("stripe_connect_account_id").eq("id", order.seller_id).maybeSingle();
  if (!seller?.stripe_connect_account_id) return { ok: false, error: "The seller has no payout account." };

  const { data: claimed } = await service.from("orders").update({ status: "releasing" }).eq("id", orderId).eq("status", order.status).select("id");
  if (!claimed?.length) return { ok: false, error: "This order was just updated. Refresh and try again." };

  let transferId: string;
  try {
    const share = await sellerShare(order.stripe_charge_id, order);
    const transfer = await stripe.transfers.create(
      {
        amount: share.amount,
        currency: share.currency,
        destination: seller.stripe_connect_account_id,
        source_transaction: order.stripe_charge_id,
        transfer_group: order.id,
        metadata: { order_id: order.id },
      },
      { idempotencyKey: `release-${order.id}` },
    );
    transferId = transfer.id;
  } catch (err) {
    console.error(`Releasing order ${order.id} to the seller failed:`, err);
    await service.from("orders").update({ status: order.status }).eq("id", orderId).eq("status", "releasing");
    return { ok: false, error: "The payout couldn't be made right now. Nothing was paid; try again later." };
  }

  const now = new Date().toISOString();
  await service.from("orders").update({ status: "completed", released_at: now, stripe_transfer_id: transferId, resolved_at: order.status === "disputed" ? now : null, resolution }).eq("id", orderId);
  const amount = formatPrice(order.subtotal_minor, order.currency_code);
  const payload = { order_id: order.id, listing_id: order.listing_id };
  await notifyOrderParty(service, order.seller_id, "order_released", "notifyReleasedSeller", { amount, title: listingTitle(order) }, payload);
  if (resolution !== "buyer_confirmed") {
    await notifyOrderParty(service, order.buyer_id, "order_released", "notifyReleasedBuyer", { amount, title: listingTitle(order) }, payload);
  }
  return { ok: true };
}

// Refunds the buyer in full (item price, protection fee and any shipping). Nothing has been
// transferred to the seller yet, so there's nothing to reverse.
export async function refundOrder(orderId: string, from: readonly string[], resolution: string): Promise<MoneyOutcome> {
  const stripe = getStripe();
  if (!stripe) return { ok: false, error: "Payments are not configured." };
  const service = createServiceClient();
  const order = await loadOrder(service, orderId);
  if (!order || !from.includes(order.status)) return { ok: false, error: "This order can't be refunded." };
  const { data: payment } = await service.from("payments").select("provider_payment_id").eq("order_id", orderId).maybeSingle();
  if (!payment?.provider_payment_id) return { ok: false, error: "No payment found for this order." };

  const { data: claimed } = await service.from("orders").update({ status: "refunding" }).eq("id", orderId).eq("status", order.status).select("id");
  if (!claimed?.length) return { ok: false, error: "This order was just updated. Refresh and try again." };

  try {
    await stripe.refunds.create({ payment_intent: payment.provider_payment_id }, { idempotencyKey: `refund-${order.id}` });
  } catch (err) {
    console.error(`Refunding order ${order.id} failed:`, err);
    await service.from("orders").update({ status: order.status }).eq("id", orderId).eq("status", "refunding");
    return { ok: false, error: "The refund couldn't be made right now. Nothing was refunded; try again later." };
  }

  const now = new Date().toISOString();
  await service.from("orders").update({ status: "refunded", resolved_at: now, resolution }).eq("id", orderId);
  await service.from("payments").update({ status: "refunded", refunded_at: now }).eq("order_id", orderId);
  const amount = formatPrice(order.total_minor, order.currency_code);
  const payload = { order_id: order.id, listing_id: order.listing_id };
  await notifyOrderParty(service, order.buyer_id, "order_refunded", "notifyRefundedBuyer", { amount, title: listingTitle(order) }, payload);
  await notifyOrderParty(service, order.seller_id, "order_refunded", "notifyRefundedSeller", { amount, title: listingTitle(order) }, payload);
  return { ok: true };
}

