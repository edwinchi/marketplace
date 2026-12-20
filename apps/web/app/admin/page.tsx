import Link from "next/link";
import {
  Users, Store, MessageSquare, Heart, Handshake, Star, Sparkles, DollarSign,
  Building2, User as UserIcon, TrendingUp, MapPin, Tag, Clock, Eye, ShieldAlert, Flag, Megaphone,
} from "lucide-react";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { isAdminEmail } from "@/lib/admin";
import { getAdminStats } from "@/lib/admin-stats";
import { getVisitSourceStats } from "@/lib/marketing-stats";
import { formatPrice } from "@/lib/money";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { RequireLoginToggle } from "@/components/admin/require-login-toggle";
import { LanguageToggles } from "@/components/admin/language-toggles";
import { CollapsedLimitSetting } from "@/components/admin/collapsed-limit-setting";
import { ListenFreeAccessToggle } from "@/components/admin/listen-free-access-toggle";
import { SellerProGlobalUnlockToggle } from "@/components/admin/seller-pro-global-unlock-toggle";
import { NewListingNotificationsToggle } from "@/components/admin/new-listing-notifications-toggle";
import { BuyerFeeSettings } from "@/components/admin/buyer-fee-settings";
import { AdBumpPriceSetting } from "@/components/admin/ad-bump-price-setting";
import { PostnlLabelPriceSetting } from "@/components/admin/postnl-label-price-setting";
import { BackfillEmbeddingsButton } from "@/components/admin/backfill-embeddings-button";
import { BackfillModerationButton } from "@/components/admin/backfill-moderation-button";
import { BackfillCoordinatesButton } from "@/components/admin/backfill-coordinates-button";
import { GrantAiUsesForm } from "@/components/admin/grant-ai-uses-form";
import { OpenRouterStatusCard } from "@/components/admin/openrouter-status-card";
import { AiFallbackProvidersCard } from "@/components/admin/ai-fallback-providers-card";
import { HealthCheckCard } from "@/components/admin/health-check-card";
import { AuditLogCard } from "@/components/admin/audit-log-card";
import { getRequireLoginSetting, getListenFreeAccessSetting, getSellerProGlobalUnlockSetting, getNewListingNotificationsGlobalUnlockSetting } from "@/lib/app-settings";
import { getOpenRouterStatus } from "@/lib/openrouter-status";
import { getAiFallbackProviderStatus } from "@/lib/ai-fallback-provider-status";
import { getLatestHealthCheck } from "@/lib/health-check";
import { getDisabledLocales } from "@/lib/language-settings";
import { getNumericSetting } from "@/lib/numeric-settings";
import { slugPath } from "@/lib/slug";
import { settleOrder } from "@/app/admin/order-actions";
import { settleReport } from "@/app/admin/report-actions";
import { PAUSE_AFTER_REPORTS, PAUSE_WINDOW_DAYS } from "@/lib/report-pause";

function AdminLoginScreen() {
  return (
    <div className="relative flex min-h-[calc(100dvh-4rem)] items-center justify-center overflow-hidden bg-[linear-gradient(155deg,#082040_0%,#0a2c5c_55%,#063018_100%)] px-4 py-16">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-32 -left-32 size-96 rounded-full bg-[#e89818]/20 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-32 -bottom-32 size-96 rounded-full bg-[#008848]/25 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.06)_1px,transparent_0)] bg-size-[28px_28px]"
      />

      <div className="relative w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <div className="rounded-2xl bg-white px-6 py-3 shadow-lg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg?v=5" alt="MarketitNow" className="h-8 w-auto" />
          </div>
        </div>

        <div className="rounded-2xl border border-white/50 bg-white/60 p-8 shadow-2xl backdrop-blur-xl">
          <div className="mb-6 text-center">
            <p className="text-xs font-semibold tracking-widest text-[#b97a0f] uppercase">Restricted access</p>
            <h1 className="mt-1 text-xl font-bold text-[#082040]">Executive Dashboard</h1>
            <p className="mt-2 text-sm text-[#082040]/60">Sign in with your administrator account to continue.</p>
          </div>
          <AdminLoginForm />
        </div>

        <p className="mt-6 text-center text-xs text-white/30">
          <Link href="/" className="underline underline-offset-2 hover:text-white/60">
            Back to MarketitNow
          </Link>
        </p>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  sublabel,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  sublabel?: string;
  accent: string;
}) {
  return (
    <div className="flex items-start gap-4 rounded-xl border bg-card p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${accent}`}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-2xl font-bold tracking-tight">{value}</p>
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {sublabel && <p className="mt-0.5 text-xs text-muted-foreground/80">{sublabel}</p>}
      </div>
    </div>
  );
}

function BarRow({ label, count, max }: { label: string; count: number; max: number }) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0;
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-40 shrink-0 truncate text-muted-foreground">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-[linear-gradient(to_right,#082040,#e89818)] transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-6 shrink-0 text-right font-semibold">{count}</span>
    </div>
  );
}

export default async function AdminDashboardPage() {
  const { user } = await getCurrentUserAndProfileForRender();
  if (!user || !isAdminEmail(user.email)) return <AdminLoginScreen />;

  const [stats, requireLogin, disabledLocales, collapsedLimit, listenFreeAccess, sellerProGlobalUnlock, newListingNotificationsUnlock, buyerFeePercent, buyerFeeMin, buyerFeeMax, adBumpPriceCents, { count: embeddingsRemaining }, { count: flaggedCount }, { count: openAiReportsCount }, openRouterStatus, healthCheck, sourceStats] = await Promise.all([
    getAdminStats(),
    getRequireLoginSetting(),
    getDisabledLocales(),
    getNumericSetting("category_group_collapsed_limit"),
    getListenFreeAccessSetting(),
    getSellerProGlobalUnlockSetting(),
    getNewListingNotificationsGlobalUnlockSetting(),
    getNumericSetting("buyer_fee_percent_x100"),
    getNumericSetting("buyer_fee_min_cents"),
    getNumericSetting("buyer_fee_max_cents"),
    getNumericSetting("ad_bump_price_cents"),
    // Service-role client, not the normal RLS-bound one -- this needs a true count across every
    // seller's listings (RLS's listing_read policy would otherwise only count active listings plus
    // this admin's own).
    createServiceClient().from("listings").select("id", { count: "exact", head: true }).is("title_embedding", null).neq("status", "deleted"),
    createServiceClient().from("listings").select("id", { count: "exact", head: true }).eq("moderation_status", "flagged"),
    createServiceClient().from("ai_output_reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    getOpenRouterStatus(),
    getLatestHealthCheck(),
    getVisitSourceStats(),
  ]);
  const postnlLabelPriceCents = await getNumericSetting("postnl_label_price_cents");
  const { count: moderationRemaining } = await createServiceClient().from("listings").select("id", { count: "exact", head: true }).eq("moderation_status", "pending").neq("status", "deleted");
  const { count: coordinatesRemaining } = await createServiceClient().from("locations").select("id", { count: "exact", head: true }).is("latitude", null);
  // Protected payments: money currently held, and orders a buyer reported a problem with.
  const { data: heldOrders } = await createServiceClient()
    .from("orders")
    .select("id, status, subtotal_minor, total_minor, currency_code, created_at, release_due_at, disputed_at, dispute_reason, listings(id, title)")
    .in("status", ["paid", "item_shipped", "disputed", "releasing", "refunding"])
    .order("created_at", { ascending: false })
    .limit(50);
  const disputedOrders = (heldOrders ?? []).filter((o) => o.status === "disputed");

  // Reported ads: open reports grouped per ad, paused ones first.
  const { data: openReports } = await createServiceClient()
    .from("reports")
    .select("reported_listing_id, reason_code, description, created_at, listings!reports_reported_listing_id_fkey(id, title, status)")
    .eq("status", "open")
    .not("reported_listing_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(300);
  const reportedAds = [
    ...(openReports ?? [])
      .reduce((m, r) => {
        const l = Array.isArray(r.listings) ? r.listings[0] : r.listings;
        if (!l || l.status === "deleted") return m;
        const e = m.get(l.id) ?? { id: l.id, title: l.title, status: l.status, reasons: [] as string[], notes: [] as string[], last: r.created_at };
        e.reasons.push(r.reason_code);
        if (r.description) e.notes.push(r.description);
        m.set(l.id, e);
        return m;
      }, new Map<string, { id: string; title: string; status: string; reasons: string[]; notes: string[]; last: string }>())
      .values(),
  ].sort((a, b) => Number(b.status === "paused") - Number(a.status === "paused") || b.reasons.length - a.reasons.length);
  const aiFallbackProviderStatus = getAiFallbackProviderStatus();
  const maxCategory = Math.max(1, ...stats.topCategories.map(([, c]) => c));
  const maxCity = Math.max(1, ...stats.topCities.map(([, c]) => c));

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b pb-6">
        <div>
          <p className="text-xs font-semibold tracking-wide text-primary-ink uppercase">MarketitNow</p>
          <h1 className="text-2xl font-bold tracking-tight text-[#082040]">Executive Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">Real, live figures straight from the database — no sample or placeholder data.</p>
        </div>
        <div className="flex items-center gap-2">
          {!!flaggedCount && (
            <Link
              href="/admin/moderation"
              className="flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-1.5 text-sm font-medium text-destructive transition-all duration-150 hover:-translate-y-0.5"
            >
              <ShieldAlert className="size-4" /> {flaggedCount} flagged for review
            </Link>
          )}
          {!!openAiReportsCount && (
            <Link
              href="/admin/ai-reports"
              className="flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-1.5 text-sm font-medium text-destructive transition-all duration-150 hover:-translate-y-0.5"
            >
              <Flag className="size-4" /> {openAiReportsCount} AI report{openAiReportsCount === 1 ? "" : "s"}
            </Link>
          )}
          <Link href="/admin/partners" className="rounded-lg border px-3 py-1.5 text-sm font-medium transition-all duration-150 hover:-translate-y-0.5 hover:border-[#e89818]/50">
            Partner outreach
          </Link>
          <Link href="/" className="rounded-lg border px-3 py-1.5 text-sm font-medium transition-all duration-150 hover:-translate-y-0.5 hover:border-[#e89818]/50">
            Back to site
          </Link>
        </div>
      </div>

      <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <RequireLoginToggle initial={requireLogin} />
        <LanguageToggles disabledLocales={[...disabledLocales]} />
        <ListenFreeAccessToggle initial={listenFreeAccess} />
        <SellerProGlobalUnlockToggle initial={sellerProGlobalUnlock} />
        <NewListingNotificationsToggle initial={newListingNotificationsUnlock} />
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <p className="text-sm font-semibold text-[#082040]">Category pages</p>
          <CollapsedLimitSetting initial={collapsedLimit} />
        </div>
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <BuyerFeeSettings initial={{ percentX100: buyerFeePercent, minCents: buyerFeeMin, maxCents: buyerFeeMax }} />
        </div>
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <AdBumpPriceSetting initial={{ priceCents: adBumpPriceCents }} />
          <PostnlLabelPriceSetting initial={{ priceCents: postnlLabelPriceCents }} />
        </div>
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <BackfillEmbeddingsButton initialRemaining={embeddingsRemaining ?? 0} />
          <BackfillCoordinatesButton initialRemaining={coordinatesRemaining ?? 0} />
          <BackfillModerationButton initialRemaining={moderationRemaining ?? 0} />
        </div>
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <GrantAiUsesForm />
        </div>
        <HealthCheckCard result={healthCheck} />
        <AuditLogCard />
        <OpenRouterStatusCard status={openRouterStatus} />
        <AiFallbackProvidersCard status={aiFallbackProviderStatus} />
      </div>

      {/* Primary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Eye} label="Visitors today" value={stats.visitorsToday} sublabel={`${stats.visitorsLast7Days} in the last 7 days`} accent="bg-[#008848]/10 text-brand-green" />
        <StatCard icon={Users} label="Total users" value={stats.totalUsers} sublabel={`${stats.businessUsers} business · ${stats.privateUsers} private`} accent="bg-[#082040]/10 text-[#082040]" />
        <StatCard icon={Store} label="Active listings" value={stats.activeListings} sublabel={`${stats.deletedListings} removed`} accent="bg-[#e89818]/10 text-primary-ink" />
        <StatCard
          icon={DollarSign}
          label="Active inventory value"
          value={formatPrice(stats.totalValueUsd, "USD", "en", false)}
          sublabel={stats.valueConvertedFrom < stats.valueTotalActive ? `${stats.valueTotalActive - stats.valueConvertedFrom} listing(s) not convertible` : "Converted to USD live"}
          accent="bg-[#008848]/10 text-brand-green"
        />
        <StatCard icon={Sparkles} label="AI photo analyses used" value={stats.totalAiUses} sublabel="Across all accounts" accent="bg-[#082040]/10 text-[#082040]" />
      </div>

      {/* Secondary KPIs */}
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard
          icon={Handshake}
          label="Sold on MarketitNow"
          value={stats.soldHere}
          sublabel={`${stats.soldElsewhere} sold elsewhere · ${stats.notSelling} no longer selling`}
          accent="bg-[#008848]/10 text-brand-green"
        />
        <StatCard icon={MessageSquare} label="Conversations" value={stats.totalConversations} sublabel={`${stats.totalMessages} messages`} accent="bg-muted text-foreground" />
        <StatCard icon={Handshake} label="Offers made" value={stats.totalOffers} accent="bg-muted text-foreground" />
        <StatCard icon={Heart} label="Favorites" value={stats.totalFavorites} accent="bg-muted text-foreground" />
        <StatCard icon={Star} label="Reviews" value={stats.totalReviews} accent="bg-muted text-foreground" />
      </div>

      {/* Protected payments: held money and reported problems an admin has to settle */}
      <div className="mt-8 rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-[#082040]">
          <Handshake className="size-4" /> Protected payments
        </h2>
        <p className="mb-4 text-xs text-muted-foreground">
          {heldOrders?.length ?? 0} order{heldOrders?.length === 1 ? "" : "s"} with money held · {disputedOrders.length} problem{disputedOrders.length === 1 ? "" : "s"} reported. Held money is paid to the seller when the buyer confirms, or automatically on the release date; it&apos;s refunded if the seller doesn&apos;t ship within 7 days.
        </p>
        {disputedOrders.length ? (
          <ul className="flex flex-col gap-3">
            {disputedOrders.map((o) => {
              const l = Array.isArray(o.listings) ? o.listings[0] : o.listings;
              return (
                <li key={o.id} className="flex flex-col gap-2 rounded-md border border-[#e89818]/40 bg-[#e89818]/5 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium wrap-anywhere">{l ? <Link href={`/listings/${slugPath(l.title, l.id)}`} className="hover:underline">{l.title}</Link> : "Order"}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatPrice(o.total_minor, o.currency_code)} paid · reported {o.disputed_at ? new Date(o.disputed_at).toLocaleDateString("en-GB") : ""}
                    </span>
                  </div>
                  {o.dispute_reason && <p className="whitespace-pre-line text-xs wrap-anywhere">“{o.dispute_reason}”</p>}
                  <div className="flex flex-wrap gap-2">
                    <form action={settleOrder.bind(null, o.id, "release")}>
                      <button type="submit" className="rounded-md border px-3 py-1 text-xs font-medium hover:bg-muted">
                        Pay seller {formatPrice(o.subtotal_minor, o.currency_code)}
                      </button>
                    </form>
                    <form action={settleOrder.bind(null, o.id, "refund")}>
                      <button type="submit" className="rounded-md border border-destructive/40 px-3 py-1 text-xs font-medium text-destructive hover:bg-destructive/5">
                        Refund buyer {formatPrice(o.total_minor, o.currency_code)}
                      </button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No problems to settle.</p>
        )}
      </div>

      {/* Reported ads: scam protection pauses an ad automatically; an admin restores or removes it */}
      <div className="mt-8 rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-[#082040]">
          <Flag className="size-4" /> Reported ads
        </h2>
        <p className="mb-4 text-xs text-muted-foreground">
          {reportedAds.length} ad{reportedAds.length === 1 ? "" : "s"} with open reports · {reportedAds.filter((a) => a.status === "paused").length} paused. An ad pauses
          automatically after {PAUSE_AFTER_REPORTS} scam, banned-item, spam or offensive reports from different accounts within {PAUSE_WINDOW_DAYS} days.
          The seller can bring it back by confirming their phone by SMS code, or you decide here.
        </p>
        {reportedAds.length ? (
          <ul className="flex flex-col gap-3">
            {reportedAds.slice(0, 30).map((a) => (
              <li key={a.id} className={`flex flex-col gap-2 rounded-md border p-3 text-sm ${a.status === "paused" ? "border-destructive/40 bg-destructive/5" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium wrap-anywhere">
                    <Link href={`/listings/${slugPath(a.title, a.id)}`} className="hover:underline">{a.title}</Link>
                    {a.status !== "active" && <span className="ms-2 rounded bg-muted px-1.5 py-0.5 text-[11px]">{a.status}</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {a.reasons.length} report{a.reasons.length === 1 ? "" : "s"}: {[...new Set(a.reasons)].map((r) => r.replaceAll("_", " ")).join(", ")}
                  </span>
                </div>
                {a.notes.slice(0, 3).map((n, i) => (
                  <p key={i} className="whitespace-pre-line text-xs wrap-anywhere">“{n}”</p>
                ))}
                <div className="flex flex-wrap gap-2">
                  <form action={settleReport.bind(null, a.id, "restore")}>
                    <button type="submit" className="rounded-md border px-3 py-1 text-xs font-medium hover:bg-muted">
                      {a.status === "paused" ? "Put the ad back" : "Dismiss reports"}
                    </button>
                  </form>
                  <form action={settleReport.bind(null, a.id, "remove")}>
                    <button type="submit" className="rounded-md border border-destructive/40 px-3 py-1 text-xs font-medium text-destructive hover:bg-destructive/5">
                      Remove the ad
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No open reports.</p>
        )}
      </div>

      {/* Post-an-ad funnel: where people drop off between "Sell now" and a published ad */}
      <div className="mt-8 rounded-xl border bg-card p-5 shadow-sm">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-[#082040]">
          <Store className="size-4" /> Posting an ad, last 14 days
        </h2>
        <p className="mb-4 text-xs text-muted-foreground">Signed-in people at each step, counted once per day. MarketitNow&apos;s own accounts are left out.</p>
        {stats.postAdFunnel ? (
          <div className="flex flex-col gap-2.5">
            {(
              [
                ["Opened Sell now", stats.postAdFunnel.start],
                ["Reached details", stats.postAdFunnel.details],
                ["Published", stats.postAdFunnel.done],
              ] as const
            ).map(([label, count]) => (
              <BarRow
                key={label}
                label={`${label}${stats.postAdFunnel!.start > 0 ? ` (${Math.round((count / stats.postAdFunnel!.start) * 100)}%)` : ""}`}
                count={count}
                max={Math.max(1, stats.postAdFunnel!.start)}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Not switched on yet: run migration 20260101010900_post_ad_funnel.sql in Supabase.</p>
        )}
      </div>

      {stats.visitorsByDay.length > 0 && (
        <div className="mt-8 rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#082040]">
            <Eye className="size-4" /> Visitors, last 14 days
          </h2>
          <div className="flex flex-col gap-2.5">
            {[...stats.visitorsByDay].reverse().map(({ day, count }) => (
              <BarRow key={day} label={day} count={count} max={Math.max(1, ...stats.visitorsByDay.map((d) => d.count))} />
            ))}
          </div>
        </div>
      )}

      {/* Where visitors come from (lib/marketing-stats.ts): which channel works. */}
      <div className="mt-8 rounded-xl border bg-card p-5 shadow-sm" data-testid="visit-sources">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-[#082040]">
          <Megaphone className="size-4" /> Where visitors come from, last 30 days
        </h2>
        {sourceStats.ready ? (
          <>
            <p className="mb-4 text-xs text-muted-foreground">
              One count per visitor per day. Tag links you send yourself, e.g. https://marketitnow.net/?utm_source=email&amp;utm_campaign=burkina. Links from WhatsApp and email apps without a tag show as &quot;direct&quot;.
            </p>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {[
                { title: "Visits by channel", rows: sourceStats.bySource },
                { title: "Visits by country", rows: sourceStats.byCountry },
                { title: "New members by channel they came from", rows: sourceStats.signupsBySource },
                { title: "Tagged campaigns", rows: sourceStats.byCampaign },
              ].map(({ title, rows }) => (
                <div key={title}>
                  <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">{title}</p>
                  {rows.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {rows.map((r) => (
                        <BarRow key={r.label} label={r.label} count={r.count} max={Math.max(1, ...rows.map((x) => x.count))} />
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Nothing yet.</p>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Not switched on yet: run migration 20260101011700_visit_sources.sql in Supabase.</p>
        )}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Top categories */}
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#082040]">
            <Tag className="size-4" /> Top categories by active listings
          </h2>
          {stats.topCategories.length > 0 ? (
            <div className="flex flex-col gap-2.5">
              {stats.topCategories.map(([name, count]) => (
                <BarRow key={name} label={name} count={count} max={maxCategory} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No active listings yet.</p>
          )}
        </div>

        {/* Top cities */}
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#082040]">
            <MapPin className="size-4" /> Top cities by active listings
          </h2>
          {stats.topCities.length > 0 ? (
            <div className="flex flex-col gap-2.5">
              {stats.topCities.map(([name, count]) => (
                <BarRow key={name} label={name} count={count} max={maxCity} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No active listings yet.</p>
          )}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Recent listings */}
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#082040]">
            <TrendingUp className="size-4" /> Most recent listings
          </h2>
          <div className="flex flex-col gap-3">
            {stats.recentListings.map((l) => (
              <Link key={l.id} href={`/listings/${slugPath(l.title, l.id)}`} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm transition-colors hover:bg-accent/40">
                <div className="min-w-0">
                  <p className="truncate font-medium">{l.title}</p>
                  <p className="text-xs text-muted-foreground">{l.sellerName} · {l.status}</p>
                </div>
                <span className="shrink-0 font-semibold">{formatPrice(l.priceMinor ?? 0, l.currency)}</span>
              </Link>
            ))}
            {stats.recentListings.length === 0 && <p className="text-sm text-muted-foreground">No listings yet.</p>}
          </div>
        </div>

        {/* Recent users */}
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#082040]">
            <Clock className="size-4" /> Most recent sign-ups
          </h2>
          <div className="flex flex-col gap-3">
            {stats.recentUsers.map((u) => (
              <div key={u.id} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  {u.accountType === "business" ? <Building2 className="size-4" /> : <UserIcon className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{u.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">{u.accountType}</p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">{new Date(u.createdAt).toLocaleDateString()}</span>
              </div>
            ))}
            {stats.recentUsers.length === 0 && <p className="text-sm text-muted-foreground">No users yet.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
