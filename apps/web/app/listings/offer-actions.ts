"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createTranslator } from "next-intl";
import { createServiceClient } from "@/lib/supabase/service";
import { formatPrice, toMinorUnits } from "@/lib/money";
import { SUPPORTED_LOCALES, type Locale } from "@/i18n/request";

export type OfferFormState = { error: string | null; success?: boolean };

export async function createOffer(_prevState: OfferFormState, formData: FormData): Promise<OfferFormState> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return { error: "Sign in to make an offer." };

  const listingId = String(formData.get("listing_id") ?? "");
  const amount = Number(formData.get("amount"));
  if (!listingId || !amount || amount <= 0) return { error: "Enter a valid offer amount." };

  const supabase = await createClient();
  const { data: listing } = await supabase
    .from("listings")
    .select("seller_id, currency_code, offers_allowed, is_reserved, status")
    .eq("id", listingId)
    .single();
  if (!listing) return { error: "Listing not found." };
  if (!listing.offers_allowed || listing.status !== "active") return { error: "This seller isn't accepting offers." };
  if (listing.is_reserved) return { error: "This item is reserved for another buyer right now." };
  if (listing.seller_id === profile.id) return { error: "You can't make an offer on your own listing." };

  const { error } = await supabase.from("offers").insert({
    listing_id: listingId,
    buyer_id: profile.id,
    amount_minor: toMinorUnits(amount),
    currency_code: listing.currency_code,
  });
  if (error) return { error: error.message };

  // See app/listings/actions.ts for why this targets the route pattern, not a guessed resolved
  // slug URL -- /listings/[...slug] can't be reconstructed here without a DB round-trip.
  revalidatePath("/listings/[...slug]", "page");
  return { error: null, success: true };
}

// The seller accepts or declines a pending offer on their own ad. Offers have no update policy for
// sellers (RLS only lets the two parties read them), so ownership is checked here and the change
// is made with the service client. The buyer gets an in-app notification in their own language.
export async function respondToOffer(formData: FormData) {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return;
  const offerId = String(formData.get("offer_id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!offerId || (decision !== "accepted" && decision !== "declined")) return;

  const service = createServiceClient();
  const { data: offer } = await service.from("offers").select("id, listing_id, buyer_id, status, amount_minor, currency_code").eq("id", offerId).maybeSingle();
  if (!offer || offer.status !== "pending") return;
  const { data: listing } = await service.from("listings").select("id, seller_id, title").eq("id", offer.listing_id).maybeSingle();
  if (!listing || listing.seller_id !== profile.id) return;

  // Only a still-pending offer changes, so two quick clicks can't flip a decision.
  const { data: updated } = await service.from("offers").update({ status: decision }).eq("id", offer.id).eq("status", "pending").select("id");
  if (!updated?.length) return;

  // Accepting holds the item for this buyer: the ad shows as reserved and takes no new offers or
  // Buy now. The seller can still unmark it from the ad if the deal falls through.
  if (decision === "accepted") {
    await service.from("listings").update({ is_reserved: true }).eq("id", listing.id).eq("seller_id", profile.id);
  }

  const { data: buyer } = await service.from("profiles").select("preferred_language").eq("id", offer.buyer_id).maybeSingle();
  const locale = SUPPORTED_LOCALES.includes(buyer?.preferred_language as Locale) ? (buyer!.preferred_language as Locale) : "en";
  // The buyer's own language, not the seller's: load that language's messages directly (the
  // request's next-intl config follows the seller's cookie).
  const messages = (await import(`@/messages/${locale}.json`)).default;
  const t = createTranslator({ locale, messages, namespace: "Listing" });
  const title = listing.title.length > 80 ? `${listing.title.slice(0, 79)}…` : listing.title;
  const amount = formatPrice(offer.amount_minor, offer.currency_code, locale);
  await service.from("notifications").insert({
    profile_id: offer.buyer_id,
    notification_type: decision === "accepted" ? "offer_accepted" : "offer_declined",
    title: t(decision === "accepted" ? "notifyOfferAccepted" : "notifyOfferDeclined", { amount, title }).slice(0, 200),
    payload: { listing_id: listing.id },
  });

  revalidatePath("/listings/[...slug]", "page");
  revalidatePath("/my-account/bids");
  revalidatePath("/my-account/my-listings");
}
