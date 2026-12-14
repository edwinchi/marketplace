import { unstable_cache } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";

export type PriceVerdict = "below" | "fair" | "above";

// Below this many comparable ads there is no honest "market price", so nothing is shown.
export const MIN_COMPARABLES = 5;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Compares one asking price with the median of similar ads: 20% under it reads as "below market",
// 25% over it as "above", anything in between as "fair". Pure, so it is unit-tested directly.
export function priceVerdict(priceMinor: number, comparableMinor: number[]): { verdict: PriceVerdict; count: number } | null {
  const others = comparableMinor.filter((p) => p > 0);
  if (priceMinor <= 0 || others.length < MIN_COMPARABLES) return null;
  const ratio = priceMinor / median(others);
  return { verdict: ratio < 0.8 ? "below" : ratio > 1.25 ? "above" : "fair", count: others.length };
}

// Asking prices of active fixed-price ads in the same (leaf) category and currency. Cached for an
// hour per category+currency: market prices don't move minute to minute.
const comparablePrices = unstable_cache(
  async (categoryId: string, currency: string): Promise<{ id: string; price: number }[]> => {
    const { data, error } = await createServiceClient()
      .from("listings")
      .select("id, price_minor")
      .eq("status", "active")
      .eq("category_id", categoryId)
      .eq("currency_code", currency)
      .eq("price_type", "fixed")
      .not("price_minor", "is", null)
      .limit(500);
    if (error || !data) return [];
    return data.map((r) => ({ id: r.id, price: r.price_minor ?? 0 }));
  },
  ["price-check-comparables"],
  { revalidate: 3600 },
);

export async function getPriceCheck(listing: { id: string; category_id: string; currency_code: string; price_type: string; price_minor: number | null }) {
  if (listing.price_type !== "fixed" || !listing.price_minor) return null;
  const rows = await comparablePrices(listing.category_id, listing.currency_code);
  return priceVerdict(listing.price_minor, rows.filter((r) => r.id !== listing.id).map((r) => r.price));
}
