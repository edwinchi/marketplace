import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getSiteOrigin } from "@/lib/site-url";
import { slugPath } from "@/lib/slug";
import { fulfilPaystackBump, verifyPaystack } from "@/lib/paystack";

// Where Paystack sends the seller back after paying for a bump (?reference=…). The reference is
// checked with Paystack itself (verifyPaystack) before anything happens; the webhook does the
// same, and bump_listing makes sure the ad is only bumped once.
export async function GET(request: NextRequest) {
  const origin = await getSiteOrigin();
  const reference = request.nextUrl.searchParams.get("reference") ?? request.nextUrl.searchParams.get("trxref") ?? "";
  const payment = reference ? await verifyPaystack(reference) : null;
  if (!payment) return NextResponse.redirect(`${origin}/my-account/my-listings?bump=notpaid`);

  const supabase = createServiceClient();
  const result = await fulfilPaystackBump((id) => supabase.rpc("bump_listing", { p_listing_id: id }), payment);
  const { data: listing } = await supabase.from("listings").select("id, title").eq("id", payment.metadata.listing_id).single();
  const path = listing ? `/listings/${slugPath(listing.title, listing.id)}` : "/my-account/my-listings";
  return NextResponse.redirect(`${origin}${path}?bump=${result === "failed" ? "paid_not_applied" : "success"}`);
}
