import { unstable_cache } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";

// Real counts for the homepage story ("12 new ads this week", "240 things given a second life").
// Each is shown only once it is big enough to read as a sign of life: a tiny number tells a new
// visitor the site is empty, which is worse than saying nothing. Never estimated or rounded up.
export const NEW_THIS_WEEK_MIN = 10;
export const SECOND_LIFE_MIN = 25;

export type SitePulse = { newThisWeek: number; secondLife: number };

export const getSitePulse = unstable_cache(
  async (): Promise<SitePulse> => {
    try {
      const supabase = createServiceClient();
      const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
      const [fresh, sold] = await Promise.all([
        supabase.from("listings").select("id", { count: "exact", head: true }).eq("status", "active").gte("published_at", weekAgo),
        // Sellers who closed an ad and said it sold on MarketitNow (listings.closed_reason).
        supabase.from("listings").select("id", { count: "exact", head: true }).eq("closed_reason", "sold_here"),
      ]);
      return { newThisWeek: fresh.count ?? 0, secondLife: sold.count ?? 0 };
    } catch {
      return { newThisWeek: 0, secondLife: 0 };
    }
  },
  ["site-pulse-v1"],
  { revalidate: 600 },
);

export function pulseToShow(p: SitePulse): { newThisWeek: number | null; secondLife: number | null } {
  return {
    newThisWeek: p.newThisWeek >= NEW_THIS_WEEK_MIN ? p.newThisWeek : null,
    secondLife: p.secondLife >= SECOND_LIFE_MIN ? p.secondLife : null,
  };
}
