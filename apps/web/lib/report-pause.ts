import { createTranslator } from "next-intl";
import { createServiceClient } from "@/lib/supabase/service";
import { SUPPORTED_LOCALES, type Locale } from "@/i18n/request";

type Service = ReturnType<typeof createServiceClient>;

// Scam protection (migration 20260101011400). An ad pauses after this many reports from different
// accounts within the window. Only reasons that point at a scam or a harmful ad count: "already
// sold" or "wrong category" are honest mistakes, not a reason to take an ad down.
export const PAUSE_AFTER_REPORTS = 3;
export const PAUSE_WINDOW_DAYS = 7;
export const COUNTED_REASONS = ["prohibited_item", "scam_or_fraud", "spam", "offensive_content"] as const;
// Accounts younger than this don't count, so someone can't make three fresh accounts in a minute
// to take down a competitor's ad.
const MIN_REPORTER_AGE_MS = 24 * 60 * 60 * 1000;

// Distinct reporters that count, from open reports only: reports an admin dismissed, or that were
// settled when the seller confirmed their phone again, start the count over.
export function countingReporters(
  reports: { reporter_id: string | null; reason_code: string; created_at: string }[],
  reporterCreatedAt: Map<string, string>,
  sellerId: string,
  now: number,
): number {
  const since = now - PAUSE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const ids = new Set<string>();
  for (const r of reports) {
    if (!r.reporter_id || r.reporter_id === sellerId) continue;
    if (!(COUNTED_REASONS as readonly string[]).includes(r.reason_code)) continue;
    if (new Date(r.created_at).getTime() < since) continue;
    const joined = reporterCreatedAt.get(r.reporter_id);
    if (!joined || now - new Date(joined).getTime() < MIN_REPORTER_AGE_MS) continue;
    ids.add(r.reporter_id);
  }
  return ids.size;
}

async function notifySeller(service: Service, sellerId: string, key: "notifyPaused" | "notifyRestored", title: string, listingId: string) {
  const { data: who } = await service.from("profiles").select("preferred_language").eq("id", sellerId).maybeSingle();
  const locale = SUPPORTED_LOCALES.includes(who?.preferred_language as Locale) ? (who!.preferred_language as Locale) : "en";
  const messages = (await import(`@/messages/${locale}.json`)).default;
  const t = createTranslator({ locale, messages, namespace: "Listing.paused" });
  const short = title.length > 80 ? `${title.slice(0, 79)}…` : title;
  await service.from("notifications").insert({
    profile_id: sellerId,
    notification_type: key === "notifyPaused" ? "listing_paused" : "listing_restored",
    title: t(key, { title: short }).slice(0, 200),
    payload: { listing_id: listingId },
  });
}

// Called after every new report. Pauses the ad once enough different, established accounts
// reported it, resets the seller's phone check, and tells the seller. Returns true if it paused.
export async function maybePauseListing(listingId: string): Promise<boolean> {
  const service = createServiceClient();
  const { data: listing } = await service.from("listings").select("id, title, status, seller_id").eq("id", listingId).maybeSingle();
  if (!listing || listing.status !== "active") return false;

  const since = new Date(Date.now() - PAUSE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: reports } = await service
    .from("reports")
    .select("reporter_id, reason_code, created_at")
    .eq("reported_listing_id", listingId)
    .eq("status", "open")
    .gte("created_at", since);
  const reporterIds = [...new Set((reports ?? []).map((r) => r.reporter_id).filter((id): id is string => !!id))];
  if (reporterIds.length < PAUSE_AFTER_REPORTS) return false;
  const { data: reporters } = await service.from("profiles").select("id, created_at").in("id", reporterIds);
  const joined = new Map((reporters ?? []).map((p) => [p.id, p.created_at]));
  if (countingReporters(reports ?? [], joined, listing.seller_id, Date.now()) < PAUSE_AFTER_REPORTS) return false;

  const { data: paused } = await service
    .from("listings")
    .update({ status: "paused", paused_at: new Date().toISOString() })
    .eq("id", listingId)
    .eq("status", "active")
    .select("id")
    .maybeSingle();
  if (!paused) return false;

  await service.from("profiles").update({ phone_verified: false }).eq("id", listing.seller_id);
  await notifySeller(service, listing.seller_id, "notifyPaused", listing.title, listingId);
  return true;
}

// Puts a seller's paused ads back after they confirmed their phone again, and closes the reports
// that paused them so the count starts over.
export async function restorePausedListingsForSeller(sellerId: string): Promise<number> {
  const service = createServiceClient();
  const { data: restored } = await service
    .from("listings")
    .update({ status: "active", paused_at: null })
    .eq("seller_id", sellerId)
    .eq("status", "paused")
    .select("id");
  const ids = (restored ?? []).map((l) => l.id);
  if (ids.length) {
    await service.from("reports").update({ status: "seller_reverified" }).in("reported_listing_id", ids).eq("status", "open");
  }
  return ids.length;
}

// Admin decision on a reported ad: restore it (reports dismissed) or remove it (reports upheld).
export async function settleReportedListing(listingId: string, decision: "restore" | "remove"): Promise<boolean> {
  const service = createServiceClient();
  const { data: listing } = await service.from("listings").select("id, title, status, seller_id").eq("id", listingId).maybeSingle();
  if (!listing) return false;
  if (decision === "restore") {
    if (listing.status === "paused") {
      await service.from("listings").update({ status: "active", paused_at: null }).eq("id", listingId).eq("status", "paused");
      await notifySeller(service, listing.seller_id, "notifyRestored", listing.title, listingId);
    }
    await service.from("reports").update({ status: "dismissed" }).eq("reported_listing_id", listingId).eq("status", "open");
  } else {
    const now = new Date().toISOString();
    await service.from("listings").update({ status: "deleted", deleted_at: now, paused_at: null }).eq("id", listingId);
    await service.from("listings").update({ closed_reason: "not_selling", closed_at: now }).eq("id", listingId).is("closed_reason", null);
    await service.from("reports").update({ status: "actioned" }).eq("reported_listing_id", listingId).eq("status", "open");
  }
  return true;
}
