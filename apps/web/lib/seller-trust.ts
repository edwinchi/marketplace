import { createServiceClient } from "@/lib/supabase/service";

export type LastSeen = "today" | "week" | "month";
export type SellerTrust = { emailVerified: boolean; phoneVerified: boolean; idVerified: boolean; lastSeen: LastSeen | null; whatsapp: boolean };

// Trust signals shown on an ad's seller card (supabase/migrations/20260101010000). Null when the
// columns aren't there yet, so the ad page simply shows nothing extra instead of failing.
export async function getSellerTrust(sellerId: string): Promise<SellerTrust | null> {
  const { data, error } = await createServiceClient()
    .from("profiles_public")
    .select("email_verified, phone_verified, stripe_connect_charges_enabled, last_seen, whatsapp_enabled")
    .eq("id", sellerId)
    .maybeSingle();
  if (error || !data) return null;
  const lastSeen = data.last_seen === "today" || data.last_seen === "week" || data.last_seen === "month" ? data.last_seen : null;
  return {
    emailVerified: !!data.email_verified,
    phoneVerified: !!data.phone_verified,
    idVerified: !!data.stripe_connect_charges_enabled,
    lastSeen,
    whatsapp: !!data.whatsapp_enabled,
  };
}

// How many of this seller's ads sold on MarketitNow: Direct buy orders, plus ads the seller marked
// sold and said "On MarketitNow" (listings.closed_reason, 20260101011200). Zero on any error, so
// pages just leave the line out.
export async function getSoldHereCount(sellerId: string): Promise<number> {
  const { count, error } = await createServiceClient()
    .from("listings")
    .select("id", { count: "exact", head: true })
    .eq("seller_id", sellerId)
    .eq("status", "sold")
    .eq("closed_reason", "sold_here");
  return error ? 0 : (count ?? 0);
}

// "Verified" means something was actually checked: the phone number by SMS code
// (lib/sms-verify.ts), or ID and bank details by Stripe for payouts. A confirmed email alone isn't
// enough. Same rule as profiles_public.verified (20260101011100), used by cards and the filter.
export function isVerifiedSeller(trust: SellerTrust | null): boolean {
  return !!trust && (trust.phoneVerified || trust.idVerified);
}

// wa.me needs the full international number as digits only: "+237 6 87 58 68 79" -> "237687586879",
// "0031 6 1234 5678" -> "31612345678". Numbers without a country code can't be dialled from
// abroad, so they get no WhatsApp link at all (the view also hides the button for them).
export function whatsappDigits(phone: string): string | null {
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else {
    return null;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}
