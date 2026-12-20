import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  chargeAmountMinor,
  chargeCurrency,
  cleanChargeMinor,
  fulfilPaystackPayment,
  parseMetadata,
  paystackCurrencies,
  startPaystackPayment,
  validPaystackSignature,
  verifyPaystack,
  type PaystackStore,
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

describe("metadata", () => {
  it("accepts only our three paid features", () => {
    expect(parseMetadata({ type: "listing_bump", listing_id: "l", profile_id: "p" })?.type).toBe("listing_bump");
    expect(parseMetadata(JSON.stringify({ type: "homepage_placement", listing_id: "l", profile_id: "p" }))?.type).toBe("homepage_placement");
    expect(parseMetadata({ type: "listing_tier_upgrade", listing_id: "l", profile_id: "p", tier: "premium" })?.tier).toBe("premium");
    expect(parseMetadata({ type: "listing_tier_upgrade", listing_id: "l", profile_id: "p", tier: "gold" })).toBeNull();
    expect(parseMetadata({ type: "refund", listing_id: "l", profile_id: "p" })).toBeNull();
    expect(parseMetadata("not json")).toBeNull();
  });
});

describe("starting a payment", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("sends Paystack the converted price, currency, feature and return URL", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_x");
    vi.stubEnv("PAYSTACK_CURRENCIES", "NGN,USD");
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ status: true, data: { authorization_url: "https://checkout.paystack.com/abc" } })));
    vi.stubGlobal("fetch", fetchMock);
    const url = await startPaystackPayment({ email: "", profileId: "p1", listingId: "l1", listingCurrency: "EUR", eurCents: 499, type: "homepage_placement", origin: "https://marketitnow.net", rates: { USD: 1, EUR: 0.92 } });
    expect(url).toBe("https://checkout.paystack.com/abc");
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ currency: "USD", amount: 550, email: "seller-p1@users.marketitnow.net", callback_url: "https://marketitnow.net/api/paystack/callback", metadata: { type: "homepage_placement", listing_id: "l1", profile_id: "p1" } });
    expect(body.reference).toMatch(/^home_[0-9a-f]{32}$/);
  });
  it("returns null without a key or a rate", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    expect(await startPaystackPayment({ email: "a@b.c", profileId: "p", listingId: "l", listingCurrency: "NGN", eurCents: 199, type: "listing_bump", origin: "o", rates: { NGN: 1 } })).toBeNull();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_x");
    expect(await startPaystackPayment({ email: "a@b.c", profileId: "p", listingId: "l", listingCurrency: "NGN", eurCents: 199, type: "listing_bump", origin: "o", rates: null })).toBeNull();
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
    reply({ status: "success", reference: "bump_a", amount: 342000, currency: "NGN", metadata: meta });
    const p = await verifyPaystack("bump_a");
    expect(p?.metadata.listing_id).toBe(meta.listing_id);
    expect(p?.amountMinor).toBe(342000);
  });
  it("refuses failed, foreign, mismatched or odd references", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_x");
    reply({ status: "abandoned", reference: "bump_a", metadata: meta });
    expect(await verifyPaystack("bump_a")).toBeNull();
    reply({ status: "success", reference: "x", metadata: { type: "other" } });
    expect(await verifyPaystack("x")).toBeNull();
    reply({ status: "success", reference: "bump_other", metadata: meta });
    expect(await verifyPaystack("bump_a")).toBeNull();
    expect(await verifyPaystack("../../transfer")).toBeNull();
  });
  it("does nothing without a secret key", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    expect(await verifyPaystack("bump_a")).toBeNull();
  });
});

describe("applying a payment", () => {
  const payment = { reference: "r1", amountMinor: 1, currency: "NGN", metadata: { type: "homepage_placement" as const, listing_id: "l1", profile_id: "p1" } };
  // An in-memory stand-in for stripe_webhook_events with its unique id.
  const memoryStore = (applyError: string | null = null) => {
    const used = new Set<string>();
    const applied: string[] = [];
    const store: PaystackStore = {
      claim: async (ref) => (used.has(ref) ? "used" : (used.add(ref), "new")),
      release: async (ref) => void used.delete(ref),
      apply: async (m) => (applyError ? applyError : (applied.push(m.listing_id), null)),
    };
    return { store, used, applied };
  };
  it("applies once, however many times the return and the webhook arrive", async () => {
    const { store, applied } = memoryStore();
    expect(await fulfilPaystackPayment(store, payment)).toBe("applied");
    expect(await fulfilPaystackPayment(store, payment)).toBe("already");
    expect(await fulfilPaystackPayment(store, payment)).toBe("already");
    expect(applied).toEqual(["l1"]);
  });
  it("releases the reference when it can't be applied, so a webhook retry can try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { store, used } = memoryStore("Listing must be active to be featured");
    expect(await fulfilPaystackPayment(store, payment)).toBe("failed");
    expect(used.size).toBe(0);
  });
  it("fails safe when the database can't record the payment", async () => {
    const store: PaystackStore = { claim: async () => "error", release: async () => {}, apply: vi.fn(async () => null) };
    expect(await fulfilPaystackPayment(store, payment)).toBe("failed");
    expect(store.apply).not.toHaveBeenCalled();
  });
});
