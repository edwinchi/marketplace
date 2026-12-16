"use server";

import { redirect } from "next/navigation";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { getSiteOrigin } from "@/lib/site-url";
import { getStripe, EUR_CHECKOUT_PAYMENT_METHOD_TYPES } from "@/lib/stripe";
import { calculateBuyerFeeMinor, isDirectBuyEligible } from "@/lib/payments";
import { slugPath } from "@/lib/slug";
import { toStripeAmount } from "@/lib/money";
import { canShipWithPostnl } from "@/lib/postnl";
import { getNumericSetting } from "@/lib/numeric-settings";

// Direct Buy -- a protected, in-platform payment (the buyer-fee-funded model from
// supabase/migrations/20260101005100_stripe_connect.sql). The charge stays in the platform's
// Stripe balance (no transfer_data) and is only transferred to the seller once the buyer confirms
// receipt, the release date passes, or an admin settles a problem -- see lib/protected-payment.ts
// and 20260101011000_protected_payment.sql. Not a generic wallet transfer between any two users. Amounts are computed here from the
// listing's own stored price, never trusted from
// the client -- a form field carrying a price would let a buyer pay whatever they typed.
//
// Uses the service-role client, not the request-scoped one: there's no RLS insert policy for
// orders/payments (by design -- the amounts have to come from server-side computation, not a
// client-writable row), so this is the one place allowed to create them, after checking the
// request is a genuinely signed-in buyer itself.
// method: "pickup" (collect in person, the original Direct Buy) or "postnl" (the buyer pays the
// platform's fixed PostNL rate, kept by the platform (not transferred to the seller) since its PostNL
// contract pays for the label; Stripe collects a Dutch delivery address). Fixed per checkout, not
// chosen inside Stripe, because the total has to be known when the session is made.
export async function startOrderPayment(listingId: string, method: "pickup" | "postnl" = "pickup") {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) redirect("/login");

  const stripe = getStripe();
  if (!stripe) redirect(`/listings/x-${listingId}?error=payments_not_configured`);

  const supabase = createServiceClient();
  const { data: listing } = await supabase
    .from("listings")
    .select("id, title, price_minor, currency_code, seller_id, status, price_type, is_reserved, delivery_available, locations(country_code)")
    .eq("id", listingId)
    .single();
  if (!listing || !isDirectBuyEligible(listing)) redirect(`/listings/x-${listingId}?error=listing_unavailable`);
  if (listing.seller_id === profile.id) redirect(`/listings/x-${listingId}`);

  const { data: seller } = await supabase
    .from("profiles")
    .select("stripe_connect_account_id, stripe_connect_charges_enabled")
    .eq("id", listing.seller_id)
    .single();
  if (!seller?.stripe_connect_account_id || !seller.stripe_connect_charges_enabled) {
    redirect(`/listings/x-${listingId}?error=seller_not_ready`);
  }

  const listingCountry = (Array.isArray(listing.locations) ? listing.locations[0] : listing.locations)?.country_code?.trim();
  const shipWithPostnl = method === "postnl";
  if (shipWithPostnl && !canShipWithPostnl(listing, listingCountry)) redirect(`/listings/x-${listingId}?error=shipping_unavailable`);

  const itemPriceMinor = listing.price_minor ?? 0;
  const feeMinor = await calculateBuyerFeeMinor(itemPriceMinor, listing.currency_code);
  const shippingMinor = shipWithPostnl ? await getNumericSetting("postnl_label_price_cents") : 0;
  const totalMinor = itemPriceMinor + feeMinor + shippingMinor;

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .insert({
      listing_id: listing.id,
      buyer_id: profile.id,
      seller_id: listing.seller_id,
      subtotal_minor: itemPriceMinor,
      shipping_minor: shippingMinor,
      shipping_method: method,
      platform_fee_minor: feeMinor,
      total_minor: totalMinor,
      currency_code: listing.currency_code,
      status: "pending_payment",
    })
    .select("id")
    .single();
  if (orderError || !order) redirect(`/listings/x-${listingId}?error=order_failed`);

  const { data: buyerRow } = await supabase.from("profiles").select("stripe_customer_id").eq("id", profile.id).single();
  let customerId = buyerRow?.stripe_customer_id ?? undefined;
  // A stored id only resolves under the mode (test/live) it was created in -- see the identical
  // guard and real-world crash this fixed in app/my-account/ai-features/checkout-action.ts.
  if (customerId) {
    try {
      await stripe.customers.retrieve(customerId);
    } catch {
      customerId = undefined;
    }
  }
  if (!customerId) {
    const customer = await stripe.customers.create({ email: user.email ?? undefined, metadata: { profile_id: profile.id } });
    customerId = customer.id;
    await supabase.from("profiles").update({ stripe_customer_id: customerId }).eq("id", profile.id);
  }

  const origin = await getSiteOrigin();
  const listingPath = `/listings/${slugPath(listing.title, listing.id)}`;

  // Stripe's minor units aren't always ×100 like ours (zero-decimal XOF/XAF/RWF..., three-decimal
  // TND) -- see toStripeAmount. Both amounts converted the same way so the fee stays proportional.
  const stripeItem = toStripeAmount(itemPriceMinor + feeMinor, listing.currency_code);
  const stripeShipping = toStripeAmount(shippingMinor, listing.currency_code);

  // Caught rather than left to crash the page: Stripe rejects some listing currencies outright (e.g.
  // LYD isn't a supported presentment currency), and the pending order inserted above would
  // otherwise be left orphaned at pending_payment.
  let session: Awaited<ReturnType<typeof stripe.checkout.sessions.create>> | null = null;
  try {
    session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "payment",
      // EUR_CHECKOUT_PAYMENT_METHOD_TYPES's methods (iDEAL, Bancontact, ...) only support EUR --
      // applying it to a non-EUR listing would throw at session-creation time, not just omit those
      // methods, so this only overrides Stripe's default dynamic mode for EUR listings. Every other
      // currency keeps dynamic mode (card plus whatever's regionally appropriate), which was never
      // the problem -- the small-amount iDEAL exclusion (see lib/stripe.ts) is EUR-specific.
      ...(listing.currency_code === "EUR" ? { payment_method_types: EUR_CHECKOUT_PAYMENT_METHOD_TYPES } : {}),
      line_items: [
        {
          price_data: {
            currency: listing.currency_code.toLowerCase(),
            unit_amount: stripeItem,
            product_data: { name: listing.title },
          },
          quantity: 1,
        },
        ...(shipWithPostnl
          ? [{ price_data: { currency: "eur", unit_amount: stripeShipping, product_data: { name: "Shipping with PostNL", images: [`${origin}/logo-sm.png`] } }, quantity: 1 }]
          : []),
      ],
      ...(shipWithPostnl ? { shipping_address_collection: { allowed_countries: ["NL" as const] } } : {}),
      // Held, not paid out: the platform keeps the buyer fee (and the PostNL shipping charge, since
      // it pays for the label) and transfers only the item price later -- lib/protected-payment.ts.
      payment_intent_data: { transfer_group: order.id, metadata: { order_id: order.id } },
      // Confirmed live (a real 400 from Stripe, not a guess): "Managed Payments" -- enabled by
      // default on this Stripe account, a newer feature this SDK's own TypeScript types (stripe@22.6)
      // don't know about yet, hence the cast -- requires a product tax_code on every price_data line
      // item unless explicitly disabled per-session. A tax code doesn't map cleanly onto a classifieds
      // platform fee, so disabling it here (Stripe's own suggested workaround) is the honest fix,
      // not picking an arbitrary category to satisfy the requirement.
      ...({ managed_payments: { enabled: false } } as Record<string, unknown>),
      success_url: `${origin}${listingPath}?order=success`,
      cancel_url: `${origin}${listingPath}?order=canceled`,
      metadata: { type: "order_payment", order_id: order.id, shipping_method: method },
    });
  } catch (err) {
    console.error(`Checkout session creation failed for order ${order.id} (${listing.currency_code}):`, err);
  }

  if (!session?.url) {
    await supabase.from("orders").delete().eq("id", order.id).eq("status", "pending_payment");
    redirect(`${listingPath}?error=checkout_failed`);
  }
  redirect(session.url);
}
