// Seller Performance chart: time buckets and counting. Pure functions (tested in
// tests/performance.test.ts); the page fetches raw timestamps and hands them here.

export const PERIODS = ["daily", "weekly", "monthly"] as const;
export type Period = (typeof PERIODS)[number];

export const METRICS = ["views", "visitors", "phoneViews", "chats", "saves", "offers"] as const;
export type Metric = (typeof METRICS)[number];

export function isPeriod(v: unknown): v is Period {
  return typeof v === "string" && (PERIODS as readonly string[]).includes(v);
}
export function isMetric(v: unknown): v is Metric {
  return typeof v === "string" && (METRICS as readonly string[]).includes(v);
}

export type Bucket = { start: Date; end: Date };

const DAY = 86_400_000;

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

// 14 days, 12 weeks (Monday start) or 12 months, oldest first, the last one containing `now`.
export function buildBuckets(period: Period, now: Date): Bucket[] {
  const today = startOfUtcDay(now);
  if (period === "daily") {
    return Array.from({ length: 14 }, (_, i) => {
      const start = new Date(today.getTime() - (13 - i) * DAY);
      return { start, end: new Date(start.getTime() + DAY) };
    });
  }
  if (period === "weekly") {
    const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY);
    return Array.from({ length: 12 }, (_, i) => {
      const start = new Date(monday.getTime() - (11 - i) * 7 * DAY);
      return { start, end: new Date(start.getTime() + 7 * DAY) };
    });
  }
  return Array.from({ length: 12 }, (_, i) => {
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (11 - i), 1));
    return { start, end: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)) };
  });
}

// Count timestamps per bucket. With `keys`, count distinct keys per bucket instead (visitors).
export function countPerBucket(buckets: Bucket[], times: string[], keys?: (string | null)[]): number[] {
  const counts = buckets.map(() => 0);
  const seen = buckets.map(() => new Set<string>());
  times.forEach((iso, i) => {
    const t = new Date(iso).getTime();
    const b = buckets.findIndex((x) => t >= x.start.getTime() && t < x.end.getTime());
    if (b < 0) return;
    if (keys) {
      const k = keys[i];
      if (!k || seen[b].has(k)) return;
      seen[b].add(k);
    }
    counts[b] += 1;
  });
  return counts;
}

// A "nice" axis maximum (1, 2, 5 × 10^n) so gridlines land on round numbers.
export function niceMax(value: number): number {
  if (value <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * pow >= value) return step * pow;
  return 10 * pow;
}
