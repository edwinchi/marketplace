import { createServiceClient } from "@/lib/supabase/service";

// "Where visitors come from" on the admin dashboard: the last 30 days of visit_source_counts
// (app/api/track-visit/route.ts) and the channel new members signed up through
// (profiles.signup_source). ready=false until migration 20260101011700_visit_sources.sql has run.
export type VisitSourceStats = {
  ready: boolean;
  bySource: { label: string; count: number }[];
  byCountry: { label: string; count: number }[];
  byCampaign: { label: string; count: number }[];
  signupsBySource: { label: string; count: number }[];
};

const top = (m: Map<string, number>, n = 12) =>
  [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label, count]) => ({ label, count }));

export async function getVisitSourceStats(): Promise<VisitSourceStats> {
  const supabase = createServiceClient();
  const since = new Date(Date.now() - 29 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const [{ data: rows, error }, { data: members, error: memberError }] = await Promise.all([
    supabase.from("visit_source_counts").select("source, campaign, country, visits").gte("day", since),
    supabase.from("profiles").select("signup_source").not("signup_source", "is", null).gte("created_at", since),
  ]);
  if (error || memberError) return { ready: false, bySource: [], byCountry: [], byCampaign: [], signupsBySource: [] };
  const bySource = new Map<string, number>(), byCountry = new Map<string, number>(), byCampaign = new Map<string, number>(), signups = new Map<string, number>();
  const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
  for (const r of rows ?? []) {
    bySource.set(r.source, (bySource.get(r.source) ?? 0) + r.visits);
    const country = r.country ? (regionNames.of(r.country) ?? r.country) : "Unknown";
    byCountry.set(country, (byCountry.get(country) ?? 0) + r.visits);
    if (r.campaign) byCampaign.set(`${r.source} / ${r.campaign}`, (byCampaign.get(`${r.source} / ${r.campaign}`) ?? 0) + r.visits);
  }
  for (const m of members ?? []) if (m.signup_source) signups.set(m.signup_source, (signups.get(m.signup_source) ?? 0) + 1);
  return { ready: true, bySource: top(bySource), byCountry: top(byCountry), byCampaign: top(byCampaign), signupsBySource: top(signups) };
}
