"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { createServiceClient } from "@/lib/supabase/service";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { bookingUrl, parcelUrl, parseBooking, parseParcel } from "@/lib/travel";
import { getTravelAgencies } from "@/lib/travel-agencies";

export type TravelResult = { ok: true; url: string } | { ok: false; field?: string; error?: "rate" | "agency" };

// Builds the WhatsApp link for a booking or parcel request to one company on /travel and counts
// it (travel_requests: route, date, passengers, service; never the traveller's name or phone).
export async function requestTravel(kind: "booking" | "parcel", agencyId: string, raw: Record<string, unknown>): Promise<TravelResult> {
  const ip = clientIpFromHeaders(await headers());
  if (!(await checkRateLimit(`travel:${ip}`, 30, 3600))) return { ok: false, error: "rate" };
  const agency = (await getTravelAgencies()).find((a) => a.id === agencyId);
  if (!agency) return { ok: false, error: "agency" };

  const locale = await getLocale();
  if (kind === "booking") {
    const b = parseBooking(raw);
    if (!b.ok) return { ok: false, field: b.field };
    const { error } = await createServiceClient().from("travel_requests").insert({ lead_id: agency.id, kind, from_city: b.value.from, to_city: b.value.to, travel_date: b.value.date, passengers: b.value.passengers, service: b.value.service, locale });
    if (error) console.error("travel_requests insert:", error.message);
    return { ok: true, url: bookingUrl(agency, b.value) };
  }
  const p = parseParcel(raw);
  if (!p.ok) return { ok: false, field: p.field };
  const { error } = await createServiceClient().from("travel_requests").insert({ lead_id: agency.id, kind, from_city: p.value.from, to_city: p.value.to, locale });
  if (error) console.error("travel_requests insert:", error.message);
  return { ok: true, url: parcelUrl(agency, p.value) };
}
