import "server-only";
import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

// Performance chart events (table listing_events, 20260101010700). Server-only, best effort: a
// failed insert (for example before the migration has run) is logged and never breaks the page.

// A per-day, salted hash of the visitor, used only to count unique visitors per day. The salt
// is server-only and the day is part of the input, so the same person can't be followed across
// days and the hash can't be reversed to an IP address.
export function viewerKey(parts: { profileId?: string | null; ip?: string | null; userAgent?: string | null }, now = new Date()): string | null {
  const who = parts.profileId ? `p:${parts.profileId}` : parts.ip ? `a:${parts.ip}|${parts.userAgent ?? ""}` : null;
  if (!who) return null;
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "marketitnow";
  return createHash("sha256").update(`${salt}|${now.toISOString().slice(0, 10)}|${who}`).digest("hex").slice(0, 32);
}

export function recordListingEvent(event: { listingId: string; sellerProfileId: string; kind: "view" | "phone_reveal"; viewerKey: string | null }): void {
  createServiceClient()
    .from("listing_events")
    .insert({ listing_id: event.listingId, seller_profile_id: event.sellerProfileId, kind: event.kind, viewer_key: event.viewerKey })
    .then(({ error }) => {
      if (error) console.error("Failed to record listing event:", error.message);
    });
}
