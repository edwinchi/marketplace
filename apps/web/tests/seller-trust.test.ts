import { toE164 } from "@/lib/sms-verify";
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
  const base = { emailVerified: false, phoneVerified: false, idVerified: false, lastSeen: null, whatsapp: false };
  it("needs a phone checked by code or an ID checked by Stripe; a confirmed email alone isn't enough", () => {
    expect(isVerifiedSeller(null)).toBe(false);
    expect(isVerifiedSeller(base)).toBe(false);
    expect(isVerifiedSeller({ ...base, emailVerified: true })).toBe(false);
    expect(isVerifiedSeller({ ...base, phoneVerified: true })).toBe(true);
    expect(isVerifiedSeller({ ...base, idVerified: true })).toBe(true);
  });
});

describe("toE164", () => {
  it("accepts full international numbers only", () => {
    expect(toE164("+234 803 000 0000")).toBe("+2348030000000");
    expect(toE164("0031 6 1234 5678")).toBe("+31612345678");
    expect(toE164("0803 000 0000")).toBeNull();
    expect(toE164("+0 123 456 789")).toBeNull();
    expect(toE164("")).toBeNull();
    expect(toE164(null)).toBeNull();
  });
});
