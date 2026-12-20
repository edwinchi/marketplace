import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { fulfilPaystackBump, validPaystackSignature, verifyPaystack } from "@/lib/paystack";

// Paystack's webhook (set https://marketitnow.net/api/paystack/webhook in the Paystack dashboard).
// Signed with the secret key (validPaystackSignature, over the raw body). Covers a seller who pays
// but never comes back to the site. Only charge.success matters; the payment is then checked with
// Paystack again (verifyPaystack) rather than trusting the body. Bumping twice is impossible
// (bump_listing's 24-hour rule), so a repeated delivery is harmless.
export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!validPaystackSignature(rawBody, request.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let event: { event?: string; data?: { reference?: string } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Bad body" }, { status: 400 });
  }
  if (event.event !== "charge.success" || typeof event.data?.reference !== "string") return NextResponse.json({ received: true });

  const payment = await verifyPaystack(event.data.reference);
  // Not one of our bump payments (or too old): acknowledge so Paystack stops retrying.
  if (!payment) return NextResponse.json({ received: true, ignored: true });
  const supabase = createServiceClient();
  const result = await fulfilPaystackBump((id) => supabase.rpc("bump_listing", { p_listing_id: id }), payment);
  return NextResponse.json({ received: true, result });
}
