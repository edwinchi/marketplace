import { describe, expect, it } from "vitest";
import { getListingChips } from "@/lib/listing-chips";

// A stand-in for the Supabase query builder: every filter returns itself, awaiting gives `rows`.
function fakeClient(rows: unknown[]) {
  const builder: Record<string, unknown> = {};
  for (const m of ["from", "select", "in", "eq", "not", "limit"]) builder[m] = () => builder;
  builder.then = (resolve: (v: unknown) => void) => resolve({ data: rows, error: null });
  return builder as never;
}

const tr = (label: string) => ({ attribute_option_translations: [{ label, language_code: "en" }] });

describe("getListingChips", () => {
  it("formats numbers, uses option labels, keeps the 3 most useful in priority order", async () => {
    const rows = [
      { listing_id: "a", value_text: null, value_number: null, attributes: { stable_key: "colour", unit_code: null }, attribute_options: tr("Red") },
      { listing_id: "a", value_text: null, value_number: 3, attributes: { stable_key: "bedrooms", unit_code: null }, attribute_options: null },
      { listing_id: "a", value_text: null, value_number: 120, attributes: { stable_key: "living_area", unit_code: "m2" }, attribute_options: null },
      { listing_id: "a", value_text: null, value_number: null, attributes: { stable_key: "property_type", unit_code: null }, attribute_options: tr("Villa") },
      { listing_id: "b", value_text: null, value_number: 2018, attributes: { stable_key: "production_year", unit_code: "year" }, attribute_options: null },
      { listing_id: "b", value_text: null, value_number: 85000, attributes: { stable_key: "mileage", unit_code: "km" }, attribute_options: null },
    ];
    const chips = await getListingChips(fakeClient(rows), ["a", "b"], "en", (n) => `${n} bedrooms`);
    expect(chips.get("a")).toEqual(["120 m²", "3 bedrooms", "Villa"]);
    expect(chips.get("b")).toEqual(["2018", "85,000 km"]);
  });
  it("asks for nothing when there are no ads", async () => {
    expect((await getListingChips(fakeClient([]), [], "en", String)).size).toBe(0);
  });
});
