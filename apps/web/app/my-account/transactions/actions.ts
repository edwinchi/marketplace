"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { releaseOrder, notifyOrderParty } from "@/lib/protected-payment";
import { formatPrice } from "@/lib/money";

export type MarkShippedFormState = { error: string | null; success?: boolean };

// The RPC (mark_order_shipped, 20260101006900_shipping_sla_and_price_drop_alerts.sql) does the
// real seller-ownership + status checks server-side -- this action just forwards form input and
// surfaces its error message, since a crafted request straight to the RPC gets rejected the same
// way anyway.
export async function markOrderShipped(_prevState: MarkShippedFormState, formData: FormData): Promise<MarkShippedFormState> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");

  const orderId = String(formData.get("order_id") || "");
  if (!orderId) return { error: "Missing order." };

  const carrier = String(formData.get("carrier") || "").trim();
  const trackingNumber = String(formData.get("tracking_number") || "").trim();

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_order_shipped", {
    p_order_id: orderId,
    p_carrier: carrier || null,
    p_tracking_number: trackingNumber || null,
  });

  revalidatePath("/my-account/transactions");
  if (error) return { error: error.message };
  return { error: null, success: true };
}

// Protected payment, buyer side (lib/protected-payment.ts). Confirming pays the held item price to
// the seller; reporting a problem stops the automatic release until an admin settles it.
export type OrderActionState = { error: string | null; success?: boolean };

export async function confirmOrderReceived(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");
  const orderId = String(formData.get("order_id") || "");
  const service = createServiceClient();
  const { data: order } = await service.from("orders").select("buyer_id").eq("id", orderId).maybeSingle();
  if (!order || order.buyer_id !== profile.id) return { error: "Order not found." };
  const result = await releaseOrder(orderId, ["paid", "item_shipped"], "buyer_confirmed");
  revalidatePath("/my-account/transactions");
  return result.ok ? { error: null, success: true } : { error: result.error };
}

export async function reportOrderProblem(_prev: OrderActionState, formData: FormData): Promise<OrderActionState> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");
  const orderId = String(formData.get("order_id") || "");
  const reason = String(formData.get("reason") || "").trim().slice(0, 1000);
  if (reason.length < 10) return { error: "too_short" };
  const service = createServiceClient();
  const { data: order } = await service
    .from("orders")
    .select("buyer_id, seller_id, listing_id, subtotal_minor, currency_code, listings(title)")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.buyer_id !== profile.id) return { error: "Order not found." };
  const { data: updated } = await service
    .from("orders")
    .update({ status: "disputed", disputed_at: new Date().toISOString(), dispute_reason: reason })
    .eq("id", orderId)
    .in("status", ["paid", "item_shipped"])
    .select("id");
  if (!updated?.length) return { error: "This order can no longer be disputed." };
  const listing = Array.isArray(order.listings) ? order.listings[0] : order.listings;
  await notifyOrderParty(
    service,
    order.seller_id,
    "order_disputed",
    "notifyDisputeSeller",
    { amount: formatPrice(order.subtotal_minor, order.currency_code), title: listing?.title ?? "" },
    { order_id: orderId, listing_id: order.listing_id },
  );
  revalidatePath("/my-account/transactions");
  revalidatePath("/admin");
  return { error: null, success: true };
}
