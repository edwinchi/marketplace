import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { normalizeHours, type BusinessStore } from "@/lib/business-stores";

// A seller's stores, with the name / Google Maps link / registration-document flag from
// 20260101010700 merged in when those columns exist (separate query, so this keeps working
// before that migration has run). The document path itself never leaves the server.
export async function loadStores(supabase: SupabaseClient<Database>, profileId: string): Promise<BusinessStore[]> {
  const { data: rows } = await supabase
    .from("business_stores")
    .select("id, region, city, address, directions, opening_hours, timezone, photo_keys")
    .eq("profile_id", profileId)
    .order("sort_order")
    .order("created_at");
  const stores: BusinessStore[] = (rows ?? []).map((r) => ({ ...r, opening_hours: normalizeHours(r.opening_hours) }));
  if (!stores.length) return stores;

  const { data: extras } = await supabase
    .from("business_stores")
    .select("id, name, maps_url, registration_doc_path")
    .in("id", stores.map((s) => s.id));
  const byId = new Map((extras ?? []).map((e) => [e.id, e]));
  return stores.map((s) => {
    const e = byId.get(s.id);
    return e ? { ...s, name: e.name, maps_url: e.maps_url, has_registration_doc: !!e.registration_doc_path } : s;
  });
}
