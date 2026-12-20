import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));

const { countryName, resolveSearchCountry } = await import("@/lib/search-country");

describe("country for searches", () => {
  const withAds = ["CM", "NG", "NL"];
  it("defaults to the visitor's country when it has ads", () => {
    expect(resolveSearchCountry(undefined, "CM", withAds)).toBe("CM");
    expect(resolveSearchCountry(undefined, "nl", withAds)).toBe("NL");
  });
  it("shows all countries when the visitor's country has no ads, or isn't known", () => {
    expect(resolveSearchCountry(undefined, "DE", withAds)).toBeNull();
    expect(resolveSearchCountry(undefined, null, withAds)).toBeNull();
  });
  it("follows the visitor's choice, including All countries", () => {
    expect(resolveSearchCountry("ng", "CM", withAds)).toBe("NG");
    expect(resolveSearchCountry("all", "CM", withAds)).toBeNull();
    expect(resolveSearchCountry("XX", "CM", withAds)).toBe("CM");
  });
  it("names countries in the visitor's language", () => {
    expect(countryName("CM", "en")).toBe("Cameroon");
    expect(countryName("CM", "fr")).toBe("Cameroun");
    expect(countryName("NL", "nl")).toBe("Nederland");
  });
});
