import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;
type Translations = { label: string; language_code: string }[] | null | undefined;

// Attributes that name a brand: "brand" for goods, "vehicle_make" for cars and motorbikes.
export const BRAND_ATTRIBUTE_KEYS = ["brand", "vehicle_make"] as const;

// Which details show as chips on an ad card, most useful first (at most CHIP_LIMIT per card):
// size and rooms for property, make/year/mileage for vehicles, brand/size/colour for goods,
// contract details for jobs. The condition chip comes from listings.condition_code separately.
const CHIP_PRIORITY = [
  "living_area",
  "bedrooms",
  "property_type",
  "vehicle_make",
  "vehicle_model",
  "production_year",
  "mileage",
  "fuel_type",
  "transmission",
  "brand",
  "clothing_size",
  "material",
  "colour",
  "employment_type",
  "workplace_type",
] as const;
const CHIP_LIMIT = 3;

function labelFor(translations: Translations, locale: string): string | null {
  if (!translations?.length) return null;
  return (translations.find((t) => t.language_code === locale) ?? translations.find((t) => t.language_code === "en") ?? translations[0]).label;
}

function one<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export type BrandOption = { key: string; label: string; count: number; listingIds: string[] };

// Brands among the active ads in these categories, most ads first. A brand is either picked from
// the attribute's list or typed by the seller ("Nike", "IKEA"), so brands are grouped by name,
// case-insensitively; `key` is the lower-case name the Brand filter puts in the URL.
export async function getBrandOptions(supabase: Client, scopeIds: string[], locale: string): Promise<BrandOption[]> {
  if (!scopeIds.length) return [];
  const { data, error } = await supabase
    .from("listing_attribute_values")
    .select("listing_id, value_text, attributes!inner(stable_key), listings!inner(status, category_id), attribute_options(attribute_option_translations(label, language_code))")
    .in("attributes.stable_key", [...BRAND_ATTRIBUTE_KEYS])
    .eq("listings.status", "active")
    .in("listings.category_id", scopeIds)
    .limit(5000);
  if (error || !data) return [];
  const byKey = new Map<string, BrandOption>();
  for (const row of data) {
    const label = (labelFor(one(row.attribute_options)?.attribute_option_translations, locale) ?? row.value_text ?? "").trim();
    if (!label) continue;
    const key = label.toLowerCase();
    const entry = byKey.get(key) ?? { key, label, count: 0, listingIds: [] };
    if (!entry.listingIds.includes(row.listing_id)) {
      entry.listingIds.push(row.listing_id);
      entry.count += 1;
    }
    byKey.set(key, entry);
  }
  return [...byKey.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

// Up to three short detail chips per ad ("120 m²", "3 bedrooms", "Toyota", "2018", "M").
export async function getListingChips(
  supabase: Client,
  listingIds: string[],
  locale: string,
  bedroomsLabel: (count: number) => string,
): Promise<Map<string, string[]>> {
  const chips = new Map<string, string[]>();
  if (!listingIds.length) return chips;
  const { data, error } = await supabase
    .from("listing_attribute_values")
    .select("listing_id, value_text, value_number, attributes!inner(stable_key, unit_code), attribute_options(attribute_option_translations(label, language_code))")
    .in("listing_id", listingIds)
    .in("attributes.stable_key", [...CHIP_PRIORITY]);
  if (error || !data) return chips;
  const number = new Intl.NumberFormat(locale);
  const perListing = new Map<string, { rank: number; text: string }[]>();
  for (const row of data) {
    const attribute = one(row.attributes);
    if (!attribute) continue;
    const rank = (CHIP_PRIORITY as readonly string[]).indexOf(attribute.stable_key);
    const option = labelFor(one(row.attribute_options)?.attribute_option_translations, locale);
    let text: string | null = option ?? row.value_text ?? null;
    if (!text && row.value_number != null) {
      const n = row.value_number;
      if (attribute.stable_key === "bedrooms") text = bedroomsLabel(n);
      else if (attribute.stable_key === "production_year") text = String(n);
      else if (attribute.stable_key === "living_area") text = `${number.format(n)} m²`;
      else if (attribute.stable_key === "mileage") text = `${number.format(n)} km`;
      else text = attribute.unit_code ? `${number.format(n)} ${attribute.unit_code}` : number.format(n);
    }
    if (!text) continue;
    const list = perListing.get(row.listing_id) ?? [];
    list.push({ rank, text });
    perListing.set(row.listing_id, list);
  }
  for (const [id, list] of perListing) {
    chips.set(
      id,
      list
        .sort((a, b) => a.rank - b.rank)
        .slice(0, CHIP_LIMIT)
        .map((c) => c.text),
    );
  }
  return chips;
}
