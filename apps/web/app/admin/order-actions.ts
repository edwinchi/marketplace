"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { isAdminEmail } from "@/lib/admin";
import { recordAdminAction } from "@/lib/audit";
import { refundOrder, releaseOrder } from "@/lib/protected-payment";

// Settles a protected-payment order a buyer reported a problem with: pay the seller, or refund
// the buyer in full. Also usable on a held order that was never disputed (e.g. a seller asks for
// a cancellation). Every decision is written to the admin audit log.
export async function settleOrder(orderId: string, decision: "release" | "refund") {
  const { user, profile: admin } = await getCurrentUserAndProfile();
  if (!user || !isAdminEmail(user.email)) throw new Error("Not authorized");
  const result =
    decision === "release"
      ? await releaseOrder(orderId, ["paid", "item_shipped", "disputed"], "admin_released")
      : await refundOrder(orderId, ["paid", "item_shipped", "disputed"], "admin_refunded");
  if (!result.ok) throw new Error(result.error);
  await recordAdminAction({
    actorProfileId: admin?.id ?? null,
    action: decision === "release" ? "order.release" : "order.refund",
    entityType: "order",
    entityId: orderId,
    previous: null,
    next: { decision },
  });
  revalidatePath("/admin");
}
