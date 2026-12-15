import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Eye, Users, Phone, MessageCircle, Heart, HandCoins, Check } from "lucide-react";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { PERIODS, METRICS, buildBuckets, countPerBucket, isMetric, isPeriod, type Metric, type Period } from "@/lib/performance";
import { BarChart } from "@/components/account/bar-chart";
import { cn } from "@/lib/utils";

const ICONS: Record<Metric, typeof Eye> = { views: Eye, visitors: Users, phoneViews: Phone, chats: MessageCircle, saves: Heart, offers: HandCoins };
// Views, visitors and phone views are counted from the day per-day tracking started.
const TRACKED: Metric[] = ["views", "visitors", "phoneViews"];
const TRACKING_SINCE = "2026-12-15";

type Supa = ReturnType<typeof createServiceClient>;

// Supabase returns at most 1000 rows per request; page through (capped) for busy sellers.
async function pageAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null }>, cap = 20000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < cap; from += 1000) {
    const { data } = await fetchPage(from, from + 999);
    if (!data?.length) break;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

async function loadSeries(supabase: Supa, sellerId: string, since: string) {
  const { data: listings } = await supabase.from("listings").select("id").eq("seller_id", sellerId).neq("status", "deleted").limit(2000);
  const ids = (listings ?? []).map((l) => l.id);
  const byListing = async (table: "conversations" | "favorites" | "offers") =>
    ids.length
      ? pageAll<{ created_at: string }>((a, b) => supabase.from(table).select("created_at").in("listing_id", ids).gte("created_at", since).range(a, b))
      : [];
  const [events, chats, saves, offers] = await Promise.all([
    pageAll<{ created_at: string; kind: string; viewer_key: string | null }>((a, b) =>
      supabase.from("listing_events").select("created_at, kind, viewer_key").eq("seller_profile_id", sellerId).gte("created_at", since).range(a, b),
    ),
    byListing("conversations"),
    byListing("favorites"),
    byListing("offers"),
  ]);
  const views = events.filter((e) => e.kind === "view");
  return {
    views: { times: views.map((e) => e.created_at) },
    visitors: { times: views.map((e) => e.created_at), keys: views.map((e) => e.viewer_key) },
    phoneViews: { times: events.filter((e) => e.kind === "phone_reveal").map((e) => e.created_at) },
    chats: { times: chats.map((r) => r.created_at) },
    saves: { times: saves.map((r) => r.created_at) },
    offers: { times: offers.map((r) => r.created_at) },
  } satisfies Record<Metric, { times: string[]; keys?: (string | null)[] }>;
}

export default async function PerformancePage({ searchParams }: { searchParams: Promise<{ period?: string; metric?: string }> }) {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login");
  const sp = await searchParams;
  const period: Period = isPeriod(sp.period) ? sp.period : "daily";
  const metric: Metric = isMetric(sp.metric) ? sp.metric : "views";
  const [t, locale] = await Promise.all([getTranslations("Performance"), getLocale()]);

  const buckets = buildBuckets(period, new Date());
  const series = await loadSeries(createServiceClient(), profile.id, buckets[0].start.toISOString());
  const counts = Object.fromEntries(
    METRICS.map((m) => {
      const sr: { times: string[]; keys?: (string | null)[] } = series[m];
      return [m, countPerBucket(buckets, sr.times, sr.keys)];
    }),
  ) as Record<Metric, number[]>;
  const totals = Object.fromEntries(METRICS.map((m) => [m, counts[m].reduce((a, b) => a + b, 0)])) as Record<Metric, number>;

  const fmt =
    period === "monthly"
      ? new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" })
      : new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", timeZone: "UTC" });
  const labels = buckets.map((b) => fmt.format(b.start));
  const range = `${new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(buckets[0].start)} – ${new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(buckets[buckets.length - 1].end.getTime() - 1))}`;
  const href = (p: Period, m: Metric) => `?period=${p}&metric=${m}`;
  const nf = new Intl.NumberFormat(locale);
  const trackedFrom = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(TRACKING_SINCE));

  return (
    <section className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-foreground/10">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold">{t("title")}</h1>
          <p className="text-xs text-muted-foreground">{range}</p>
        </div>
        <nav aria-label={t("period")} className="flex gap-1.5">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={href(p, metric)}
              aria-current={p === period ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-sm font-medium transition-colors",
                p === period ? "border-[#008848]/30 bg-[#008848]/10 text-[#046637]" : "hover:bg-muted"
              )}
            >
              {p === period && <Check className="size-4" />}
              {t(p)}
            </Link>
          ))}
        </nav>
      </header>

      <div className="flex flex-col gap-6 px-5 py-6 sm:px-6">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {METRICS.map((m) => {
            const Icon = ICONS[m];
            return (
              <Link
                key={m}
                href={href(period, m)}
                aria-current={m === metric ? "true" : undefined}
                className={cn(
                  "flex flex-col gap-1 rounded-xl border p-3 transition-colors",
                  m === metric ? "border-[#008848] bg-[#008848]/5 ring-1 ring-[#008848]" : "hover:bg-muted/60"
                )}
              >
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Icon className={cn("size-3.5", m === metric && "text-[#008848]")} /> {t(`metrics.${m}`)}
                </span>
                <span className="text-2xl font-bold tabular-nums">{nf.format(totals[m])}</span>
              </Link>
            );
          })}
        </div>

        <div>
          <h2 className="mb-1 text-sm font-semibold">{t("chartTitle", { metric: t(`metrics.${metric}`), period: t(`per.${period}`) })}</h2>
          <p className="mb-4 text-xs text-muted-foreground">{t(`help.${metric}`)}</p>
          <BarChart labels={labels} values={counts[metric]} valueLabel={(v) => nf.format(v)} />
          {TRACKED.includes(metric) && <p className="mt-3 text-xs text-muted-foreground">{t("trackedFrom", { date: trackedFrom })}</p>}
        </div>

        <details className="rounded-xl border">
          <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium">{t("table")}</summary>
          <div className="overflow-x-auto border-t">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start font-medium">{t("date")}</th>
                  {METRICS.map((m) => (
                    <th key={m} scope="col" className="px-3 py-2 text-end font-medium">{t(`metrics.${m}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y tabular-nums">
                {labels.map((l, i) => (
                  <tr key={l}>
                    <th scope="row" className="px-3 py-1.5 text-start font-normal">{l}</th>
                    {METRICS.map((m) => (
                      <td key={m} className="px-3 py-1.5 text-end">{nf.format(counts[m][i])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>

        <div className="grid gap-2 sm:grid-cols-2">
          <Link href="/messages" className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm transition-colors hover:bg-muted/60">
            {t("openChats")} <span aria-hidden className="rtl:-scale-x-100">›</span>
          </Link>
          <Link href="/my-account/seller-insights" className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm transition-colors hover:bg-muted/60">
            {t("insights")} <span aria-hidden className="rtl:-scale-x-100">›</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
