import { describe, expect, it } from "vitest";
import { buildBuckets, countPerBucket, niceMax } from "@/lib/performance";

const NOW = new Date("2026-12-15T10:00:00Z"); // a Tuesday

describe("buildBuckets", () => {
  it("daily: 14 days ending today", () => {
    const b = buildBuckets("daily", NOW);
    expect(b).toHaveLength(14);
    expect(b[13].start.toISOString()).toBe("2026-12-15T00:00:00.000Z");
    expect(b[0].start.toISOString()).toBe("2026-12-02T00:00:00.000Z");
  });
  it("weekly: 12 Monday-start weeks", () => {
    const b = buildBuckets("weekly", NOW);
    expect(b).toHaveLength(12);
    expect(b[11].start.toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(b[11].start.getUTCDay()).toBe(1);
  });
  it("monthly: 12 months ending this month", () => {
    const b = buildBuckets("monthly", NOW);
    expect(b[11].start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(b[0].start.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(b[11].end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("countPerBucket", () => {
  const buckets = buildBuckets("daily", NOW);
  it("counts events per day and ignores out-of-range ones", () => {
    const c = countPerBucket(buckets, ["2026-12-15T01:00:00Z", "2026-12-15T23:59:00Z", "2026-12-14T12:00:00Z", "2025-01-01T00:00:00Z"]);
    expect(c[13]).toBe(2);
    expect(c[12]).toBe(1);
    expect(c.reduce((a, b) => a + b, 0)).toBe(3);
  });
  it("counts distinct keys when given", () => {
    const c = countPerBucket(buckets, ["2026-12-15T01:00:00Z", "2026-12-15T02:00:00Z", "2026-12-15T03:00:00Z"], ["a", "a", null]);
    expect(c[13]).toBe(1);
  });
});

describe("niceMax", () => {
  it("rounds up to a round axis maximum", () => {
    expect(niceMax(0)).toBe(4);
    expect(niceMax(7)).toBe(10);
    expect(niceMax(23)).toBe(25);
    expect(niceMax(130)).toBe(200);
  });
});
