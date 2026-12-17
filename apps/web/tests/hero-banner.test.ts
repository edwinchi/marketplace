import { describe, expect, it } from "vitest";
import { HERO_ROTATION, pickHeroIndex } from "@/lib/hero-banner";

describe("pickHeroIndex", () => {
  it("never shows the same photo twice in a row", () => {
    for (let last = 0; last < HERO_ROTATION.length; last++) {
      for (let r = 0; r < HERO_ROTATION.length - 1; r++) {
        expect(pickHeroIndex(last, () => r)).not.toBe(last);
      }
    }
  });
  it("can reach every other photo", () => {
    const seen = new Set(Array.from({ length: HERO_ROTATION.length - 1 }, (_, r) => pickHeroIndex(3, () => r)));
    expect(seen.size).toBe(HERO_ROTATION.length - 1);
    expect(seen.has(3)).toBe(false);
  });
  it("picks any photo on a first visit", () => {
    expect(pickHeroIndex(null, () => 0)).toBe(0);
    expect(pickHeroIndex(99, () => 8)).toBe(8);
  });
  it("has a phone version for every photo", () => {
    for (const h of HERO_ROTATION) expect(h.mobileSrc).toBe(h.src.replace(".jpg", "-m.jpg"));
  });
});
