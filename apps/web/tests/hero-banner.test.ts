import { describe, expect, it } from "vitest";
import { HERO_BANNER, HERO_ROTATION, heroBannerFor } from "@/lib/hero-banner";

describe("heroBannerFor", () => {
  it("shows the chosen photo to signed-out visitors", () => {
    expect(heroBannerFor(null)).toBe(HERO_BANNER);
  });
  it("keeps the same photo within one sign-in", () => {
    expect(heroBannerFor("2026-12-17T08:00:00Z")).toBe(heroBannerFor("2026-12-17T08:00:00Z"));
  });
  it("uses all nine photos across sign-ins", () => {
    const seen = new Set(Array.from({ length: 300 }, (_, i) => heroBannerFor(new Date(Date.UTC(2026, 11, 1) + i * 3_700_000).toISOString())));
    expect(seen.size).toBe(HERO_ROTATION.length);
  });
});
