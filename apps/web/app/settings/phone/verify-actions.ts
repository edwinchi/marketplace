"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { checkPhoneCode, isPhoneVerificationConfigured, sendPhoneCode, toE164 } from "@/lib/sms-verify";
import { restorePausedListingsForSeller } from "@/lib/report-pause";
import { releaseHeldListingsForSeller } from "@/lib/listing-checks";

export type PhoneVerifyState = { step: "idle" | "sent" | "verified"; error: "limit" | "format" | "send" | "code" | "unavailable" | null };

const SENDS_PER_DAY = 5;

// The number checked is always the one saved on the profile, read here on the server, never one
// sent from the form: a code approved for one number can't mark a different number verified.
async function savedNumber() {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return null;
  const service = createServiceClient();
  const { data } = await service.from("profiles").select("phone_number, phone_verified").eq("id", profile.id).maybeSingle();
  return { profileId: profile.id, service, e164: toE164(data?.phone_number), verified: !!data?.phone_verified };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- useActionState passes the previous state
export async function sendVerificationCode(_prev: PhoneVerifyState): Promise<PhoneVerifyState> {
  if (!isPhoneVerificationConfigured()) return { step: "idle", error: "unavailable" };
  const me = await savedNumber();
  if (!me) return { step: "idle", error: "unavailable" };
  if (me.verified) return { step: "verified", error: null };
  if (!me.e164) return { step: "idle", error: "format" };

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await me.service.from("phone_verification_sends").select("id", { count: "exact", head: true }).eq("profile_id", me.profileId).gte("created_at", since);
  if ((count ?? 0) >= SENDS_PER_DAY) return { step: "idle", error: "limit" };
  await me.service.from("phone_verification_sends").insert({ profile_id: me.profileId });

  const sent = await sendPhoneCode(me.e164, await getLocale());
  return sent ? { step: "sent", error: null } : { step: "idle", error: "send" };
}

export async function confirmVerificationCode(_prev: PhoneVerifyState, formData: FormData): Promise<PhoneVerifyState> {
  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  if (code.length < 4 || code.length > 10) return { step: "sent", error: "code" };
  const me = await savedNumber();
  if (!me || !me.e164) return { step: "idle", error: "format" };
  if (!(await checkPhoneCode(me.e164, code))) return { step: "sent", error: "code" };
  await me.service.from("profiles").update({ phone_verified: true }).eq("id", me.profileId);
  // Ads paused after reports come back once the seller confirmed their phone again.
  // Ads held by the checks before going live go live too: verified sellers are trusted.
  const released = (await restorePausedListingsForSeller(me.profileId)) + (await releaseHeldListingsForSeller(me.profileId));
  if (released) {
    revalidatePath("/my-account/my-listings");
    revalidatePath("/listings/[...slug]", "page");
  }
  revalidatePath("/settings/phone");
  return { step: "verified", error: null };
}
