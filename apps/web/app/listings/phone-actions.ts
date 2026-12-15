"use server";

import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { checkRateLimit } from "@/lib/rate-limit";
import { whatsappDigits } from "@/lib/seller-trust";
import { recordListingEvent, viewerKey } from "@/lib/listing-events";

// One seller's number at a time, on an explicit click, for a signed-in user, rate-limited.
// profiles_public used to return phone_number for EVERY profile to any signed-in session, so one
// throwaway account could download the whole user base's phone numbers in a single REST call (a
// GDPR exposure, and a ready-made spam/scam list). The view now always returns null for it
// (supabase/migrations/20260101009000), and this is the only way a number leaves the server.
// Scoped to an active listing's seller, not an arbitrary profile id, so it can't be walked across
// buyers who never published their number anywhere.
const REVEALS_PER_HOUR = 30;

export async function revealSellerPhone(listingId: string): Promise<{ phone: string | null; error: string | null }> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return { phone: null, error: "Sign in to see this number." };

  if (!(await checkRateLimit(`reveal-phone:${profile.id}`, REVEALS_PER_HOUR, 3600))) {
    return { phone: null, error: "You've viewed a lot of numbers recently — try again later." };
  }

  const supabase = createServiceClient();
  const { data: listing } = await supabase.from("listings").select("seller_id, status").eq("id", listingId).maybeSingle();
  if (!listing || listing.status !== "active") return { phone: null, error: "This listing isn't available." };

  const { data: seller } = await supabase.from("profiles").select("phone_number").eq("id", listing.seller_id).maybeSingle();
  if (!seller?.phone_number) return { phone: null, error: "This seller hasn't shared a number." };

  if (listing.seller_id !== profile.id) {
    recordListingEvent({ listingId, sellerProfileId: listing.seller_id, kind: "phone_reveal", viewerKey: viewerKey({ profileId: profile.id }) });
  }
  return { phone: seller.phone_number, error: null };
}

// WhatsApp chat with the seller, only if they switched it on (profile setting) and their number is
// international. Same gate as revealSellerPhone: signed-in, rate-limited (shared budget), one
// active listing's seller per click. The message text comes from the buyer's own UI language.
export async function sellerWhatsappLink(listingId: string, message: string): Promise<{ url: string | null; error: string | null }> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return { url: null, error: "Sign in to chat on WhatsApp." };

  if (!(await checkRateLimit(`reveal-phone:${profile.id}`, REVEALS_PER_HOUR, 3600))) {
    return { url: null, error: "You've contacted a lot of sellers recently — try again later." };
  }

  const supabase = createServiceClient();
  const { data: listing } = await supabase.from("listings").select("seller_id, status").eq("id", listingId).maybeSingle();
  if (!listing || listing.status !== "active") return { url: null, error: "This listing isn't available." };

  const { data: seller } = await supabase.from("profiles").select("phone_number, whatsapp_enabled").eq("id", listing.seller_id).maybeSingle();
  const digits = seller?.whatsapp_enabled && seller.phone_number ? whatsappDigits(seller.phone_number) : null;
  if (!digits) return { url: null, error: "This seller isn't on WhatsApp here." };

  return { url: `https://wa.me/${digits}?text=${encodeURIComponent(message.slice(0, 500))}`, error: null };
}
