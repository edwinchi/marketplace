import { createServiceClient } from "@/lib/supabase/service";

export type LastSeen = "today" | "week" | "month";
export type SellerTrust = { emailVerified: boolean; phoneVerified: boolean; lastSeen: LastSeen | null; whatsapp: boolean };

// Trust signals shown on an ad's seller card (supabase/migrations/20260101010000). Null when the
// columns aren't there yet, so the ad page simply shows nothing extra instead of failing.
export async function getSellerTrust(sellerId: string): Promise<SellerTrust | null> {
  const { data, error } = await createServiceClient()
    .from("profiles_public")
    .select("email_verified, phone_verified, last_seen, whatsapp_enabled")
    .eq("id", sellerId)
    .maybeSingle();
  if (error || !data) return null;
  const lastSeen = data.last_seen === "today" || data.last_seen === "week" || data.last_seen === "month" ? data.last_seen : null;
  return { emailVerified: !!data.email_verified, phoneVerified: !!data.phone_verified, lastSeen, whatsapp: !!data.whatsapp_enabled };
}

// A seller counts as verified once their email is confirmed; phone (SMS code) joins this once an
// SMS provider is set up in Supabase Auth.
export function isVerifiedSeller(trust: SellerTrust | null): boolean {
  return !!trust && (trust.emailVerified || trust.phoneVerified);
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
