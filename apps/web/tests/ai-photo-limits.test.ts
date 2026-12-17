import { describe, expect, it } from "vitest";
import { PHOTO_DAILY_LIMIT, PHOTO_DAILY_LIMIT_TRUSTED, photoDailyLimit } from "@/lib/ai-photo-limits";

describe("photoDailyLimit", () => {
  it("gives every seller the free daily limit", () => {
    expect(photoDailyLimit({ isAdmin: false, verified: false, sellerPro: false })).toBe(PHOTO_DAILY_LIMIT);
  });
  it("gives verified sellers and Seller Pro the higher limit", () => {
    expect(photoDailyLimit({ isAdmin: false, verified: true, sellerPro: false })).toBe(PHOTO_DAILY_LIMIT_TRUSTED);
    expect(photoDailyLimit({ isAdmin: false, verified: false, sellerPro: true })).toBe(PHOTO_DAILY_LIMIT_TRUSTED);
  });
  it("has no limit for admins", () => {
    expect(photoDailyLimit({ isAdmin: true, verified: false, sellerPro: false })).toBeNull();
  });
});
