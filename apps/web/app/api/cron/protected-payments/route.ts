import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { refundOrder, releaseOrder } from "@/lib/protected-payment";

// Daily protected-payment job (Vercel Cron, vercel.json), see lib/protected-payment.ts:
//   1. Release: shipped / handed-over orders whose release date has passed with no problem
//      reported are paid out to the seller (the buyer had 2 days after a pickup, 7 after shipping).
//   2. Refund: orders the seller never shipped or handed over within SHIP_DEADLINE_DAYS of payment
//      (the 5-day SLA plus 2 days' grace) are refunded to the buyer in full.
// Disputed orders are never touched here; an admin settles them from /admin.
export const maxDuration = 60;

const SHIP_DEADLINE_DAYS = 7;
const BATCH = 25;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const service = createServiceClient();
  const now = new Date();

  const { data: due } = await service
    .from("orders")
    .select("id")
    .eq("status", "item_shipped")
    .lte("release_due_at", now.toISOString())
    .order("release_due_at")
    .limit(BATCH);
  let released = 0;
  for (const o of due ?? []) if ((await releaseOrder(o.id, ["item_shipped"], "auto_released")).ok) released++;

  const deadline = new Date(now.getTime() - SHIP_DEADLINE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: late } = await service.from("orders").select("id").eq("status", "paid").lte("created_at", deadline).order("created_at").limit(BATCH);
  let refunded = 0;
  for (const o of late ?? []) if ((await refundOrder(o.id, ["paid"], "seller_did_not_ship")).ok) refunded++;

  return NextResponse.json({ released, refunded, due: due?.length ?? 0, late: late?.length ?? 0 });
}
