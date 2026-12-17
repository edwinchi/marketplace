"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { isAdminEmail } from "@/lib/admin";
import { recordAdminAction } from "@/lib/audit";
import { createServiceClient } from "@/lib/supabase/service";
import { createTranslator } from "next-intl";
import { SUPPORTED_LOCALES, type Locale } from "@/i18n/request";
import { grantReferralRewardFor } from "@/lib/referral-reward";

// Service-role client, not the request-scoped one -- an admin reviewing someone else's listing
// isn't its seller, so the normal listing_write RLS policy (seller_id = current_profile_id())
// wouldn't allow either action below.
export async function clearModerationFlag(listingId: string) {
  const { user, profile: admin } = await getCurrentUserAndProfile();
  if (!user || !isAdminEmail(user.email)) throw new Error("Not authorized");

  const supabase = createServiceClient();
  const { error } = await supabase.from("listings").update({ moderation_status: "clear" }).eq("id", listingId);
  if (error) throw new Error(error.message);
  // A held ad (lib/listing-checks.ts) goes live once an admin clears it, and the seller is told.
  const { data: released } = await supabase.from("listings").update({ status: "active" }).eq("id", listingId).eq("status", "held").select("title, seller_id").maybeSingle();
  if (released) {
    await notifyLive(supabase, released.seller_id, released.title, listingId);
    await grantReferralRewardFor(released.seller_id);
  }
  await recordAdminAction({ actorProfileId: admin?.id ?? null, action: "listing.moderation_clear", entityType: "listing", entityId: listingId, previous: { moderation_status: "flagged" }, next: { moderation_status: "clear" } });
  revalidatePath("/admin/moderation");
}

// Same soft-delete the seller's own deleteListing() uses (app/listings/actions.ts) -- status
// change only, nothing destroyed, so it's reversible if this turns out to be a false positive.
export async function removeFlaggedListing(listingId: string) {
  const { user, profile: admin } = await getCurrentUserAndProfile();
  if (!user || !isAdminEmail(user.email)) throw new Error("Not authorized");

  const supabase = createServiceClient();
  const { error } = await supabase
    .from("listings")
    .update({ status: "deleted", deleted_at: new Date().toISOString(), moderation_status: "clear" })
    .eq("id", listingId);
  if (error) throw new Error(error.message);
  await recordAdminAction({ actorProfileId: admin?.id ?? null, action: "listing.remove", entityType: "listing", entityId: listingId, previous: { moderation_status: "flagged" }, next: { status: "deleted" } });
  revalidatePath("/admin/moderation");
}

async function notifyLive(supabase: ReturnType<typeof createServiceClient>, sellerId: string, title: string, listingId: string) {
  const { data: who } = await supabase.from("profiles").select("preferred_language").eq("id", sellerId).maybeSingle();
  const locale = SUPPORTED_LOCALES.includes(who?.preferred_language as Locale) ? (who!.preferred_language as Locale) : "en";
  const messages = (await import(`@/messages/${locale}.json`)).default;
  const t = createTranslator({ locale, messages, namespace: "Listing.held" });
  await supabase.from("notifications").insert({
    profile_id: sellerId,
    notification_type: "listing_restored",
    title: t("notifyLive", { title: title.length > 80 ? `${title.slice(0, 79)}…` : title }).slice(0, 200),
    payload: { listing_id: listingId },
  });
}
