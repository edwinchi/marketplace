"use server";

import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { checkRateLimit } from "@/lib/rate-limit";
import { sendMessage, startConversation } from "@/app/messages/actions";

const CALLBACKS_PER_HOUR = 10;

// "Request call back": sends the seller a chat message asking them to call the buyer, with the
// buyer's own phone number from their profile (the only number involved; the seller's stays
// private). The text comes from the buyer's UI language with a {phone} placeholder.
export async function requestCallback(
  listingId: string,
  message: string,
): Promise<{ ok: true; conversationId: string } | { ok: false; error: "signin" | "phone" | "limit" | "failed" }> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) return { ok: false, error: "signin" };
  if (!(await checkRateLimit(`callback:${profile.id}`, CALLBACKS_PER_HOUR, 3600))) return { ok: false, error: "limit" };

  const { data: me } = await createServiceClient().from("profiles").select("phone_number").eq("id", profile.id).maybeSingle();
  const phone = me?.phone_number?.trim();
  if (!phone) return { ok: false, error: "phone" };

  const { conversationId } = await startConversation(listingId);
  if (!conversationId) return { ok: false, error: "failed" };
  const { error } = await sendMessage(conversationId, message.replaceAll("{phone}", phone).slice(0, 600));
  return error ? { ok: false, error: "failed" } : { ok: true, conversationId };
}
