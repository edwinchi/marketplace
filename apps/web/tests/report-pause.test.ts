import { describe, expect, it, vi } from "vitest";
import { countingReporters } from "@/lib/report-pause";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));

const NOW = new Date("2026-12-17T12:00:00Z").getTime();
const day = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const old = new Map([
  ["a", ago(30 * day)],
  ["b", ago(30 * day)],
  ["c", ago(30 * day)],
  ["fresh", ago(60 * 60 * 1000)],
]);
const r = (reporter_id: string, reason_code = "scam_or_fraud", age = day) => ({ reporter_id, reason_code, created_at: ago(age) });

describe("countingReporters", () => {
  it("counts different established accounts with a scam-type reason", () => {
    expect(countingReporters([r("a"), r("b"), r("c")], old, "seller", NOW)).toBe(3);
  });
  it("counts the same account once", () => {
    expect(countingReporters([r("a"), r("a"), r("a")], old, "seller", NOW)).toBe(1);
  });
  it("ignores honest-mistake reasons", () => {
    expect(countingReporters([r("a", "already_sold"), r("b", "wrong_category"), r("c", "other")], old, "seller", NOW)).toBe(0);
  });
  it("ignores reports older than 7 days", () => {
    expect(countingReporters([r("a", "spam", 8 * day), r("b"), r("c")], old, "seller", NOW)).toBe(2);
  });
  it("ignores accounts younger than a day and the seller", () => {
    expect(countingReporters([r("fresh"), r("seller"), r("a")], new Map([...old, ["seller", ago(90 * day)]]), "seller", NOW)).toBe(1);
  });
});
