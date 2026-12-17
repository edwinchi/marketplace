"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createTranslator } from "next-intl";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { SUPPORTED_LOCALES, type Locale } from "@/i18n/request";

export type ReplyState = { error: "too_short" | "too_long" | "not_allowed" | null; done: boolean };

// The person who received a review answers it, once (reviews.seller_reply, 20260101011300). The
// filters make the update a no-op for anyone else's review or one that already has a reply.
export async function replyToReview(reviewId: string, _prev: ReplyState, formData: FormData): Promise<ReplyState> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");

  const text = String(formData.get("reply") ?? "").trim();
  if (text.length < 2) return { error: "too_short", done: false };
  if (text.length > 1000) return { error: "too_long", done: false };

  const service = createServiceClient();
  const { data: review } = await service
    .from("reviews")
    .update({ seller_reply: text, seller_reply_at: new Date().toISOString() })
    .eq("id", reviewId)
    .eq("reviewee_profile_id", profile.id)
    .is("seller_reply", null)
    .select("reviewer_profile_id")
    .maybeSingle();
  if (!review) return { error: "not_allowed", done: false };

  // Tell the reviewer, in their own language.
  const [{ data: reviewer }, { data: me }] = await Promise.all([
    service.from("profiles").select("preferred_language").eq("id", review.reviewer_profile_id).maybeSingle(),
    service.from("profiles_public").select("display_name, username").eq("id", profile.id).maybeSingle(),
  ]);
  const locale = SUPPORTED_LOCALES.includes(reviewer?.preferred_language as Locale) ? (reviewer!.preferred_language as Locale) : "en";
  const messages = (await import(`@/messages/${locale}.json`)).default;
  const t = createTranslator({ locale, messages, namespace: "FeedbackPage" });
  await service.from("notifications").insert({
    profile_id: review.reviewer_profile_id,
    notification_type: "review_reply",
    title: t("notifyReply", { name: me?.display_name || me?.username || "MarketitNow" }).slice(0, 200),
    payload: { url: `/experiences/${profile.id}`, review_id: reviewId },
  });

  revalidatePath("/my-account/feedback");
  revalidatePath(`/experiences/${profile.id}`);
  revalidatePath("/shop/[username]", "page");
  return { error: null, done: true };
}
