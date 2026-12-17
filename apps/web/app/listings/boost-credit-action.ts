"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";

// Spends one free 7-day boost (earned by inviting a friend) on one of the seller's own live ads.
// The database checks ownership, that the ad is live and not boosted yet, and gives the credit back
// otherwise (use_boost_credit, migration 20260101011600).
export async function applyBoostCredit(listingId: string) {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");
  await createServiceClient().rpc("use_boost_credit", { p_listing: listingId, p_profile: profile.id });
  revalidatePath("/my-account/my-listings");
  revalidatePath("/");
}
