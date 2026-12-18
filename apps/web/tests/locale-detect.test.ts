import { describe, expect, it } from "vitest";
import { pickFirstVisitLocale } from "@/lib/locale-detect";

describe("pickFirstVisitLocale", () => {
  it("gives French to Burkina Faso and other French-speaking African countries on English phones", () => {
    expect(pickFirstVisitLocale("en-US,en;q=0.9", "BF")).toBe("fr");
    expect(pickFirstVisitLocale("en", "SN")).toBe("fr");
    expect(pickFirstVisitLocale(null, "CI")).toBe("fr");
    expect(pickFirstVisitLocale("fr-BF,fr;q=0.9", "BF")).toBe("fr");
  });
  it("still respects another language the phone asks for", () => {
    expect(pickFirstVisitLocale("ar,en;q=0.5", "ML")).toBe("ar");
  });
  it("leaves bilingual Cameroon and other countries to the device language", () => {
    expect(pickFirstVisitLocale("en-GB", "CM")).toBe("en");
    expect(pickFirstVisitLocale("en-US", "NG")).toBe("en");
    expect(pickFirstVisitLocale("nl-NL", "NL")).toBe("nl");
  });
  it("falls back to the country, then English", () => {
    expect(pickFirstVisitLocale("de-DE", "NL")).toBe("nl");
    expect(pickFirstVisitLocale(null, "FR")).toBe("fr");
    expect(pickFirstVisitLocale(null, "US")).toBe("en");
  });
});
