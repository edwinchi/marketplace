import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { priceVerdict } from "@/lib/price-check";

const market = [100, 110, 90, 105, 95]; // median 100

describe("priceVerdict", () => {
  it("needs at least 5 comparable ads", () => {
    expect(priceVerdict(100, [100, 100, 100, 100])).toBeNull();
  });
  it("judges against the median", () => {
    expect(priceVerdict(70, market)).toEqual({ verdict: "below", count: 5 });
    expect(priceVerdict(100, market)).toEqual({ verdict: "fair", count: 5 });
    expect(priceVerdict(124, market)).toEqual({ verdict: "fair", count: 5 });
    expect(priceVerdict(130, market)).toEqual({ verdict: "above", count: 5 });
  });
  it("ignores zero prices", () => {
    expect(priceVerdict(100, [0, 0, ...market])).toEqual({ verdict: "fair", count: 5 });
    expect(priceVerdict(0, market)).toBeNull();
  });
});
