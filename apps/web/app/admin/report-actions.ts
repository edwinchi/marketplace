"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { isAdminEmail } from "@/lib/admin";
import { recordAdminAction } from "@/lib/audit";
import { settleReportedListing } from "@/lib/report-pause";

// Admin decision on a reported ad (paused or not): put it back and dismiss the reports, or remove
// it. Written to the admin audit log.
export async function settleReport(listingId: string, decision: "restore" | "remove") {
  const { user, profile: admin } = await getCurrentUserAndProfile();
  if (!user || !isAdminEmail(user.email)) throw new Error("Not authorized");
  if (!(await settleReportedListing(listingId, decision))) throw new Error("Ad not found");
  await recordAdminAction({
    actorProfileId: admin?.id ?? null,
    action: decision === "restore" ? "listing.restore_reported" : "listing.remove_reported",
    entityType: "listing",
    entityId: listingId,
    previous: null,
    next: { decision },
  });
  revalidatePath("/admin");
}
