import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));

import { isVerifiedSeller, whatsappDigits } from "@/lib/seller-trust";

describe("whatsappDigits", () => {
  it("keeps international numbers as digits only", () => {
    expect(whatsappDigits("+237 6 87 58 68 79")).toBe("237687586879");
    expect(whatsappDigits("0031 6 1234 5678")).toBe("31612345678");
  });
  it("refuses numbers without a country code or with an impossible length", () => {
    expect(whatsappDigits("687 58 68 79")).toBeNull();
    expect(whatsappDigits("06 1234 5678")).toBeNull();
    expect(whatsappDigits("+12")).toBeNull();
  });
});

describe("isVerifiedSeller", () => {
  const base = { emailVerified: false, phoneVerified: false, lastSeen: null, whatsapp: false };
  it("needs a confirmed email or phone", () => {
    expect(isVerifiedSeller(null)).toBe(false);
    expect(isVerifiedSeller(base)).toBe(false);
    expect(isVerifiedSeller({ ...base, emailVerified: true })).toBe(true);
    expect(isVerifiedSeller({ ...base, phoneVerified: true })).toBe(true);
  });
});
