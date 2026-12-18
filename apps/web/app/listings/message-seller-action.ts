"use server";

import { redirect } from "next/navigation";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { startConversation } from "@/app/messages/actions";
import { signInHref } from "@/lib/auth-intent";

export async function messageSellerAction(listingId: string) {
  const { user } = await getCurrentUserAndProfile();
  if (!user) redirect(signInHref("message"));

  const { conversationId } = await startConversation(listingId);
  redirect(conversationId ? `/messages?c=${conversationId}` : "/messages");
}
