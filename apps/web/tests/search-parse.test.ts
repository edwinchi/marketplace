import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { hasFilters, shouldParseSearch } from "@/lib/search-parse";

describe("shouldParseSearch", () => {
  it("keeps one-word searches as plain keyword searches", () => {
    expect(shouldParseSearch("iphone")).toBe(false);
    expect(shouldParseSearch("sofa")).toBe(false);
  });
  it("sends sentences and price/place searches to the parser", () => {
    expect(shouldParseSearch("cheap phone good battery under 80k Lagos")).toBe(true);
    expect(shouldParseSearch("fiets onder 100")).toBe(true);
    expect(shouldParseSearch("frigo pas cher")).toBe(true);
    expect(shouldParseSearch("phone 50000")).toBe(true);
  });
  it("leaves a two-word product name alone", () => {
    expect(shouldParseSearch("samsung galaxy")).toBe(false);
  });
});

describe("hasFilters", () => {
  const none = { keywords: "phone", categoryId: null, priceMin: null, priceMax: null, city: null, condition: null };
  it("is false when the AI only found a keyword", () => {
    expect(hasFilters(none)).toBe(false);
    expect(hasFilters(null)).toBe(false);
  });
  it("is true with any filter", () => {
    expect(hasFilters({ ...none, priceMax: 80000 })).toBe(true);
    expect(hasFilters({ ...none, city: "Lagos" })).toBe(true);
  });
});
