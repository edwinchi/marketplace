import { describe, expect, it } from "vitest";
import { formatPrice, roundConvertedMinor } from "@/lib/money";

describe("formatPrice", () => {
  it("keeps cents when there are any, never rounding 9.99 up to 10", () => {
    expect(formatPrice(999, "EUR")).toBe("€9.99");
    expect(formatPrice(250050, "NGN")).toMatch(/2,500\.50$/);
  });
  it("shows whole amounts without .00", () => {
    expect(formatPrice(1000, "EUR")).toBe("€10");
  });
  it("rounds approximate amounts when asked", () => {
    expect(formatPrice(999, "EUR", "en", false)).toBe("€10");
  });
  it("never shows decimals for currencies without minor units (FCFA)", () => {
    expect(formatPrice(150050, "XOF")).toMatch(/CFA\s1,501$/);
  });
  it("follows the locale", () => {
    expect(formatPrice(999, "EUR", "nl")).toMatch(/9,99/);
  });
});

describe("roundConvertedMinor", () => {
  it("rounds converted prices to clean figures", () => {
    expect(roundConvertedMinor(44604500)).toBe(44600000); // FCFA 446,045 -> 446,000
    expect(roundConvertedMinor(1237)).toBe(1200); // 12.37 -> 12
    expect(roundConvertedMinor(45678)).toBe(46000); // 456.78 -> 460
    expect(roundConvertedMinor(123400)).toBe(123000); // 1,234 -> 1,230
    expect(roundConvertedMinor(123456700)).toBe(123000000); // 1,234,567 -> 1,230,000
  });
});
