import { createTranslator } from "next-intl";
import { createServiceClient } from "@/lib/supabase/service";
import { SUPPORTED_LOCALES, type Locale } from "@/i18n/request";

// Invite reward (migration 20260101011600): when an invited friend's first ad goes live, both get
// one free 7-day boost, and both are told in their own language. Safe to call on every new live
// ad: the database grants it once per friend and applies the per-person cap.
export async function grantReferralRewardFor(profileId: string): Promise<boolean> {
  const service = createServiceClient();
  const { data: referrerId, error } = await service.rpc("grant_referral_boost", { p_profile: profileId });
  if (error || !referrerId) return false;
  await Promise.all([notify(service, profileId, "notifyFriend"), notify(service, referrerId, "notifyInviter")]);
  return true;
}

async function notify(service: ReturnType<typeof createServiceClient>, profileId: string, key: "notifyFriend" | "notifyInviter") {
  const { data: who } = await service.from("profiles").select("preferred_language").eq("id", profileId).maybeSingle();
  const locale = SUPPORTED_LOCALES.includes(who?.preferred_language as Locale) ? (who!.preferred_language as Locale) : "en";
  const messages = (await import(`@/messages/${locale}.json`)).default;
  const t = createTranslator({ locale, messages, namespace: "Referral" });
  await service.from("notifications").insert({
    profile_id: profileId,
    notification_type: "referral_reward",
    title: t(key).slice(0, 200),
    payload: { url: "/my-account/my-listings" },
  });
}
