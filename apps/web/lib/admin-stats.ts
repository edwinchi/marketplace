import { createServiceClient } from "./supabase/service";
import { getExchangeRates } from "./exchange-rates";
import { convertMinorUnits } from "./money";
import { isInternalEmail } from "./admin";
import { getPostAdFunnel } from "./post-ad-funnel";

// Every number here comes straight from the live tables via the service-role client (RLS doesn't
// scope admin reads the way it does normal user queries) -- no placeholder/sample data anywhere.
// A young, real platform has small real numbers; that's what this shows, not a padded demo.
type Service = ReturnType<typeof createServiceClient>;

// Every row of a one-column query, page by page (the API returns at most 1000 rows per request).
async function allIds(fetchPage: (from: number, to: number) => PromiseLike<{ data: Record<string, string>[] | null }>, column: string): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await fetchPage(from, from + 999);
    ids.push(...(data ?? []).map((r) => r[column]));
    if (!data || data.length < 1000) return ids;
  }
}

// A "user" on the dashboard is someone who has actually used the marketplace: posted an ad, or
// bought or sold something (an order that was paid -- not one abandoned at checkout). Signing up
// alone doesn't count, and deleted accounts don't count.
// Login ids of MarketitNow's own accounts (test account, support), left out of the user count
// and the sign-ups list.
async function internalAuthIds(supabase: Service): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error || !data) return ids;
    for (const u of data.users) if (isInternalEmail(u.email)) ids.add(u.id);
    if (data.users.length < 1000) return ids;
  }
}

async function countRealUsers(supabase: Service, internal: Promise<Set<string>>) {
  const unpaid = "(pending,cancelled,canceled,expired,failed)";
  const [posters, buyers, sellers] = await Promise.all([
    allIds((a, b) => supabase.from("listings").select("seller_id").not("published_at", "is", null).range(a, b), "seller_id"),
    allIds((a, b) => supabase.from("orders").select("buyer_id").not("status", "in", unpaid).range(a, b), "buyer_id"),
    allIds((a, b) => supabase.from("orders").select("seller_id").not("status", "in", unpaid).range(a, b), "seller_id"),
  ]);
  const ids = [...new Set([...posters, ...buyers, ...sellers])];
  let total = 0;
  let business = 0;
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await supabase.from("profiles").select("account_type, status, auth_user_id").in("id", ids.slice(i, i + 200));
    const skip = await internal;
    for (const p of data ?? []) {
      if (p.status === "deleted" || (p.auth_user_id && skip.has(p.auth_user_id))) continue;
      total++;
      if (p.account_type === "business") business++;
    }
  }
  return { total, business };
}

export async function getAdminStats() {
  const supabase = createServiceClient();
  const internal = internalAuthIds(supabase);

  const [
    realUsers,
    { count: activeListings },
    { count: deletedListings },
    { count: totalMessages },
    { count: totalConversations },
    { count: totalOffers },
    { count: totalFavorites },
    { count: totalReviews },
    { data: aiUsageRows },
    { data: activeListingPrices },
    { data: categoryBreakdownRaw },
    { data: cityBreakdownRaw },
    { data: recentListings },
    { data: recentUsers },
  ] = await Promise.all([
    countRealUsers(supabase, internal),
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("status", "deleted"),
    supabase.from("messages").select("id", { count: "exact", head: true }),
    supabase.from("conversations").select("id", { count: "exact", head: true }),
    supabase.from("offers").select("id", { count: "exact", head: true }),
    supabase.from("favorites").select("listing_id", { count: "exact", head: true }),
    supabase.from("reviews").select("id", { count: "exact", head: true }),
    supabase.from("profiles").select("ai_photo_analysis_uses"),
    supabase.from("listings").select("price_minor, currency_code").eq("status", "active"),
    supabase
      .from("listings")
      .select("category_id, categories(category_translations(name, language_code))")
      .eq("status", "active"),
    supabase.from("listings").select("locations(city, country_code)").eq("status", "active"),
    supabase
      .from("listings")
      .select("id, title, price_minor, currency_code, status, published_at, profiles!listings_seller_id_fkey(display_name, username)")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(8),
    // Deleted accounts aren't sign-ups any more; internal ones are filtered out below.
    supabase
      .from("profiles")
      .select("id, username, display_name, account_type, created_at, auth_user_id")
      .or("status.is.null,status.neq.deleted")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const [skipIds, postAdFunnel] = await Promise.all([internal, getPostAdFunnel(14)]);

  // Why ads closed (listings.closed_reason, 20260101011200): the seller's own answer when marking
  // an ad sold, plus Direct buy orders (sold here) and removed ads (not selling).
  const closedCount = (reason: string) =>
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("closed_reason", reason);
  const [{ count: soldHere }, { count: soldElsewhere }, { count: notSelling }] = await Promise.all([
    closedCount("sold_here"),
    closedCount("sold_elsewhere"),
    closedCount("not_selling"),
  ]);

  // Real per-day visitor counts (see app/api/track-visit/route.ts) -- last 14 days, UTC-dated.
  // Today's own count is whatever's landed so far, not a full day's worth yet.
  const fourteenDaysAgo = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { data: visitorRows } = await supabase
    .from("daily_visitor_counts")
    .select("day, count")
    .gte("day", fourteenDaysAgo)
    .order("day", { ascending: true });
  const today = new Date().toISOString().slice(0, 10);
  const visitorsToday = visitorRows?.find((r) => r.day === today)?.count ?? 0;
  const visitorsLast7Days = (visitorRows ?? [])
    .filter((r) => r.day > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))
    .reduce((sum, r) => sum + r.count, 0);

  const totalAiUses = (aiUsageRows ?? []).reduce((sum, r) => sum + (r.ai_photo_analysis_uses ?? 0), 0);

  // Real GMV-style total, converted to a single display currency (USD) via the same live
  // exchange-rate feed the storefront's own currency switcher uses -- not a fabricated figure.
  const rates = await getExchangeRates();
  let totalValueUsd = 0;
  let convertedCount = 0;
  for (const row of activeListingPrices ?? []) {
    if (!row.price_minor) continue;
    const usd = rates ? convertMinorUnits(row.price_minor, row.currency_code, "USD", rates.rates) : row.currency_code === "USD" ? row.price_minor : null;
    if (usd != null) { totalValueUsd += usd; convertedCount++; }
  }

  const categoryCounts = new Map<string, number>();
  for (const row of categoryBreakdownRaw ?? []) {
    const cat = Array.isArray(row.categories) ? row.categories[0] : row.categories;
    const translations = cat?.category_translations ?? [];
    const name = translations.find((t: { language_code: string; name: string }) => t.language_code === "en")?.name;
    if (!name) continue;
    categoryCounts.set(name, (categoryCounts.get(name) ?? 0) + 1);
  }
  const topCategories = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

  const cityCounts = new Map<string, number>();
  for (const row of cityBreakdownRaw ?? []) {
    const loc = Array.isArray(row.locations) ? row.locations[0] : row.locations;
    if (!loc?.city) continue;
    const key = `${loc.city}, ${loc.country_code}`;
    cityCounts.set(key, (cityCounts.get(key) ?? 0) + 1);
  }
  const topCities = [...cityCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

  return {
    totalUsers: realUsers.total,
    businessUsers: realUsers.business,
    privateUsers: realUsers.total - realUsers.business,
    activeListings: activeListings ?? 0,
    deletedListings: deletedListings ?? 0,
    totalMessages: totalMessages ?? 0,
    totalConversations: totalConversations ?? 0,
    totalOffers: totalOffers ?? 0,
    totalFavorites: totalFavorites ?? 0,
    totalReviews: totalReviews ?? 0,
    soldHere: soldHere ?? 0,
    soldElsewhere: soldElsewhere ?? 0,
    notSelling: notSelling ?? 0,
    totalAiUses,
    visitorsToday,
    visitorsLast7Days,
    visitorsByDay: (visitorRows ?? []).map((r) => ({ day: r.day, count: r.count })),
    totalValueUsd,
    valueConvertedFrom: convertedCount,
    valueTotalActive: activeListingPrices?.length ?? 0,
    topCategories,
    topCities,
    recentListings: (recentListings ?? []).map((l) => {
      const seller = Array.isArray(l.profiles) ? l.profiles[0] : l.profiles;
      return { id: l.id, title: l.title, priceMinor: l.price_minor, currency: l.currency_code, status: l.status, publishedAt: l.published_at, sellerName: seller?.display_name || seller?.username || "Unknown" };
    }),
    postAdFunnel,
    recentUsers: (recentUsers ?? [])
      .filter((u) => !(u.auth_user_id && skipIds.has(u.auth_user_id)))
      .slice(0, 8)
      .map((u) => ({ id: u.id, name: u.display_name || u.username, accountType: u.account_type, createdAt: u.created_at })),
  };
}
