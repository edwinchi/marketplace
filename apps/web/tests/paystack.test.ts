import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chargeAmountMinor,
  chargeCurrency,
  cleanChargeMinor,
  fulfilPaystackBump,
  paystackCurrencies,
  validPaystackSignature,
  verifyPaystack,
  withinPaymentWindow,
} from "@/lib/paystack";

describe("which currency a bump is charged in", () => {
  it("reads the enabled currencies, main one first, ignoring ones Paystack lacks", () => {
    expect(paystackCurrencies(undefined)).toEqual(["NGN"]);
    expect(paystackCurrencies(" ngn, usd ,EUR,xaf,USD")).toEqual(["NGN", "USD"]);
    expect(paystackCurrencies("EUR")).toEqual(["NGN"]);
  });
  it("uses the seller's own currency when the account has it, else USD, else the main one", () => {
    expect(chargeCurrency("NGN", ["NGN", "USD"])).toBe("NGN");
    expect(chargeCurrency("ghs", ["GHS"])).toBe("GHS");
    expect(chargeCurrency("EUR", ["NGN", "USD"])).toBe("USD"); // Europe
    expect(chargeCurrency("XAF", ["NGN", "USD"])).toBe("USD"); // Cameroon
    expect(chargeCurrency("EUR", ["NGN"])).toBe("NGN");
  });
});

describe("bump price", () => {
  it("rounds up to a clean figure and never below Paystack's minimum", () => {
    expect(cleanChargeMinor(207, "USD")).toBe(210);
    expect(cleanChargeMinor(150, "USD")).toBe(200); // USD minimum $2
    expect(cleanChargeMinor(341_234, "NGN")).toBe(342_000);
    expect(cleanChargeMinor(3_456, "GHS")).toBe(3_500);
    expect(cleanChargeMinor(130_512, "XOF")).toBe(131_000);
    expect(cleanChargeMinor(200, "USD")).toBe(200); // exact stays exact
  });
  it("converts the EUR price from Admin with USD-based rates", () => {
    const rates = { USD: 1, EUR: 0.92, NGN: 1580 };
    expect(chargeAmountMinor(199, "USD", rates)).toBe(220); // €1.99 ≈ $2.16 -> $2.20
    expect(chargeAmountMinor(199, "NGN", rates)).toBe(342_000); // ≈ ₦3,417.5 -> ₦3,420
    expect(chargeAmountMinor(199, "NGN", null)).toBeNull();
    expect(chargeAmountMinor(199, "KES", rates)).toBeNull();
  });
});

describe("webhook signature", () => {
  const key = "sk_test_example";
  const body = JSON.stringify({ event: "charge.success", data: { reference: "bump_1" } });
  const sig = crypto.createHmac("sha512", key).update(body).digest("hex");
  it("accepts Paystack's HMAC-SHA512 of the raw body", () => {
    expect(validPaystackSignature(body, sig, key)).toBe(true);
    expect(validPaystackSignature(body, sig.toUpperCase(), key)).toBe(true);
  });
  it("rejects a wrong, missing or SHA-256 signature, or a changed body", () => {
    expect(validPaystackSignature(body + " ", sig, key)).toBe(false);
    expect(validPaystackSignature(body, null, key)).toBe(false);
    expect(validPaystackSignature(body, crypto.createHmac("sha256", key).update(body).digest("hex"), key)).toBe(false);
    expect(validPaystackSignature(body, sig, null)).toBe(false);
  });
});

describe("payment window", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  it("honours a payment for 12 hours only", () => {
    expect(withinPaymentWindow(new Date(now - 60_000), now)).toBe(true);
    expect(withinPaymentWindow(new Date(now - 11.9 * 3600_000), now)).toBe(true);
    expect(withinPaymentWindow(new Date(now - 12.1 * 3600_000), now)).toBe(false);
    expect(withinPaymentWindow(new Date("nonsense"), now)).toBe(false);
  });
});

describe("verifying with Paystack", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const reply = (data: Record<string, unknown>) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: true, data }), { status: 200 })));
  const meta = { type: "listing_bump", listing_id: "11111111-1111-4111-8111-111111111111", profile_id: "p1" };

  it("returns a recent successful bump payment", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_x");
    reply({ status: "success", reference: "bump_a", amount: 342000, currency: "NGN", paid_at: new Date().toISOString(), metadata: meta });
    const p = await verifyPaystack("bump_a");
    expect(p?.metadata.listing_id).toBe(meta.listing_id);
    expect(p?.amountMinor).toBe(342000);
  });
  it("refuses failed, foreign, old or odd references", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_x");
    reply({ status: "abandoned", reference: "bump_a", paid_at: new Date().toISOString(), metadata: meta });
    expect(await verifyPaystack("bump_a")).toBeNull();
    reply({ status: "success", reference: "x", paid_at: new Date().toISOString(), metadata: { type: "other" } });
    expect(await verifyPaystack("x")).toBeNull();
    reply({ status: "success", reference: "bump_old", paid_at: "2026-01-01T00:00:00Z", metadata: meta });
    expect(await verifyPaystack("bump_old")).toBeNull();
    expect(await verifyPaystack("../../transfer")).toBeNull();
  });
  it("does nothing without a secret key", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    expect(await verifyPaystack("bump_a")).toBeNull();
  });
});

describe("applying the bump", () => {
  const payment = { reference: "r", amountMinor: 1, currency: "NGN", paidAt: new Date(), metadata: { type: "listing_bump" as const, listing_id: "l1", profile_id: "p1" } };
  it("bumps once; a second delivery is reported as already done", async () => {
    const ok = vi.fn(async () => ({ error: null }));
    expect(await fulfilPaystackBump(ok, payment)).toBe("bumped");
    expect(ok).toHaveBeenCalledWith("l1");
    const again = async () => ({ error: { message: "This listing was already bumped in the last 24 hours" } });
    expect(await fulfilPaystackBump(again, payment)).toBe("already");
    const gone = async () => ({ error: { message: "Listing must be active to be bumped" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fulfilPaystackBump(gone, payment)).toBe("failed");
  });
});
