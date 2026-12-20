import { unstable_cache } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";

// Country for searches (owner, 2026-12-20): a search shows ads from the visitor's own country by
// default -- Vercel's free x-vercel-ip-country header, no extra lookup -- with "All countries" one
// click away. Only countries that actually have active ads are offered.

// Country codes with at least one active ad, refreshed hourly.
export const getCountriesWithAds = unstable_cache(
  async (): Promise<string[]> => {
    const { data } = await createServiceClient().from("listings").select("locations!inner(country_code)").eq("status", "active").limit(10000);
    const codes = new Set<string>();
    for (const row of data ?? []) {
      const loc = row.locations as unknown as { country_code: string | null } | { country_code: string | null }[] | null;
      const code = (Array.isArray(loc) ? loc[0] : loc)?.country_code;
      if (code) codes.add(code.toUpperCase());
    }
    return [...codes].sort();
  },
  ["countries-with-ads-v1"],
  { revalidate: 3600 },
);

// "all" (or any unknown code) -> no country filter. No choice made yet -> the visitor's own country,
// when it has ads; otherwise all countries.
export function resolveSearchCountry(param: string | undefined, ipCountry: string | null | undefined, withAds: string[]): string | null {
  const p = param?.trim().toUpperCase();
  if (p === "ALL") return null;
  if (p && withAds.includes(p)) return p;
  const ip = ipCountry?.trim().toUpperCase();
  return ip && withAds.includes(ip) ? ip : null;
}

export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
