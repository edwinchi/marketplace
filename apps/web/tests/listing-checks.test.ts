import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("sharp", () => ({ default: () => ({}) }));

import { decideChecks, hasPaymentLure, priceRatio } from "@/lib/listing-checks";

const base = { ratio: null, verified: false, photoReused: false, paymentLure: false, stockPhoto: false };

describe("priceRatio", () => {
  it("needs at least 5 similar ads", () => {
    expect(priceRatio(100, [100, 100, 100, 100])).toBeNull();
  });
  it("compares with the middle price", () => {
    expect(priceRatio(50, [100, 100, 100, 100, 1000])).toBe(0.5);
    expect(priceRatio(150, [100, 200, 100, 200, 100, 200])).toBe(1);
  });
  it("ignores ads without a price", () => {
    expect(priceRatio(null, [1, 2, 3, 4, 5])).toBeNull();
  });
});

describe("decideChecks (owner's rule, 2026-12-17)", () => {
  it("holds an unverified seller's ad more than 50% below normal", () => {
    const d = decideChecks({ ...base, ratio: 0.4 });
    expect(d.hold).toBe(true);
    expect(d.reasons).toContain("price_far_below");
  });
  it("lets a verified seller's very low price go live with the buyer note, flagged", () => {
    const d = decideChecks({ ...base, ratio: 0.4, verified: true });
    expect(d).toMatchObject({ hold: false, priceNote: true, flag: true });
  });
  it("puts 25-45% below normal live with the note, not in the admin queue", () => {
    const d = decideChecks({ ...base, ratio: 0.6 });
    expect(d).toMatchObject({ hold: false, priceNote: true, flag: false, reasons: ["price_below"] });
  });
  it("treats 45-50% below from an unverified seller like the note case", () => {
    expect(decideChecks({ ...base, ratio: 0.52 })).toMatchObject({ hold: false, priceNote: true });
  });
  it("holds unverified sellers for a reused photo or a payment lure", () => {
    expect(decideChecks({ ...base, photoReused: true }).hold).toBe(true);
    expect(decideChecks({ ...base, paymentLure: true }).hold).toBe(true);
  });
  it("only flags a stock photo", () => {
    expect(decideChecks({ ...base, stockPhoto: true })).toMatchObject({ hold: false, flag: true });
  });
  it("does nothing for a normal ad", () => {
    expect(decideChecks({ ...base, ratio: 1 })).toMatchObject({ hold: false, priceNote: false, flag: false, reasons: [] });
  });
});

describe("hasPaymentLure", () => {
  it("spots crypto, gift cards, money transfer and pay-first", () => {
    expect(hasPaymentLure("Pay with USDT only")).toBe(true);
    expect(hasPaymentLure("I accept iTunes cards")).toBe(true);
    expect(hasPaymentLure("Send via Western Union and I ship")).toBe(true);
    expect(hasPaymentLure("Payment before delivery please")).toBe(true);
    expect(hasPaymentLure("Paiement d'avance obligatoire")).toBe(true);
    expect(hasPaymentLure("wallet 0x52908400098527886E0F7030069857D2E4169EE7")).toBe(true);
  });
  it("leaves normal ads alone, including rental deposits", () => {
    expect(hasPaymentLure("Two bedroom flat, one month deposit and rent in advance")).toBe(false);
    expect(hasPaymentLure("iPhone 13, 128GB, battery 89%, pickup in Ikeja")).toBe(false);
    expect(hasPaymentLure("Vélo en bon état, acompte possible")).toBe(false);
  });
});
