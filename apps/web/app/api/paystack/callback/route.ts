import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getSiteOrigin } from "@/lib/site-url";
import { slugPath } from "@/lib/slug";
import { fulfilPaystackPayment, paystackStore, verifyPaystack } from "@/lib/paystack";

// Where Paystack sends the seller back after paying for a bump, homepage placement or boost
// (?reference=…). The reference is checked with Paystack itself (verifyPaystack) before anything
// happens; the webhook does the same, and the payment is applied only once (paystackStore).
const RESULT = { listing_bump: "bump", homepage_placement: "home", listing_tier_upgrade: "boost" } as const;

export async function GET(request: NextRequest) {
  const origin = await getSiteOrigin();
  const reference = request.nextUrl.searchParams.get("reference") ?? request.nextUrl.searchParams.get("trxref") ?? "";
  const payment = reference ? await verifyPaystack(reference) : null;
  if (!payment) return NextResponse.redirect(`${origin}/my-account/my-listings?paid=no`);

  const supabase = createServiceClient();
  const result = await fulfilPaystackPayment(paystackStore(supabase), payment);
  const { data: listing } = await supabase.from("listings").select("id, title").eq("id", payment.metadata.listing_id).single();
  const path = listing ? `/listings/${slugPath(listing.title, listing.id)}` : "/my-account/my-listings";
  return NextResponse.redirect(`${origin}${path}?paid=${result === "failed" ? "not_applied" : RESULT[payment.metadata.type]}`);
}
