import { createServiceClient } from "@/lib/supabase/service";
import type { TravelAgency } from "@/lib/travel";

// Bus and parcel companies shown on /travel: partner leads in transport with a WhatsApp number,
// switched on for /travel (Admin > Partner outreach) and not opted out. Server only.
export async function getTravelAgencies(): Promise<TravelAgency[]> {
  const { data, error } = await createServiceClient()
    .from("partner_leads")
    .select("id, name, cities, language, whatsapp_phone, status, travel_listed")
    .eq("category", "transport_courier")
    .eq("travel_listed", true)
    .neq("status", "opted_out")
    .not("whatsapp_phone", "is", null)
    .order("name");
  if (error) {
    console.error("travel agencies:", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({ id: r.id, name: r.name, cities: r.cities, language: r.language === "fr" ? "fr" : "en", whatsapp: r.whatsapp_phone! }));
}
