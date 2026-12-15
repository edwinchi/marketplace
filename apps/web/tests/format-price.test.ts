import { describe, expect, it } from "vitest";
import { formatPrice } from "@/lib/money";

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
