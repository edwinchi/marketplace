import crypto from "node:crypto";
import { convertMinorUnits } from "@/lib/money";

// Paystack (owner, 2026-12-20: "paystack payments for bumps in Africa and Europe"). Paystack has
// no EUR and no XAF: a business can only charge the currencies its Paystack account is enabled
// for -- NGN (and USD) in Nigeria, GHS in Ghana, KES (and USD) in Kenya, ZAR in South Africa, XOF
// in Côte d'Ivoire. So a seller pays in their own currency when the account has it, and everyone
// else (Europe, Cameroon, ...) pays by card in USD, or else in the account's main currency.
// PAYSTACK_CURRENCIES lists what the owner's account has, main currency first (default "NGN").
//
// Amounts: Paystack wants subunits ×100 for every currency, XOF included (no fractions) -- the
// same as this app's own minor units, so price_minor-style numbers go straight through.

const API = "https://api.paystack.co";

// Paystack's minimum charge per currency, in subunits (its supported-currencies table).
const MIN_MINOR: Record<string, number> = { NGN: 5000, USD: 200, GHS: 10, ZAR: 100, KES: 300, XOF: 100 };

export function paystackSecret(): string | null {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  return key ? key : null;
}

export function paystackCurrencies(raw = process.env.PAYSTACK_CURRENCIES): string[] {
  const list = (raw ?? "NGN")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter((c) => c in MIN_MINOR);
  return list.length ? [...new Set(list)] : ["NGN"];
}

// The currency a seller whose ads are priced in `sellerCurrency` is charged in.
export function chargeCurrency(sellerCurrency: string, enabled: string[]): string {
  const own = sellerCurrency.toUpperCase();
  if (enabled.includes(own)) return own;
  if (enabled.includes("USD")) return "USD";
  return enabled[0];
}

// Rounds a converted amount UP to a clean figure (never below the EUR price set in Admin):
// under 10 units to 0.10 (USD 2.07 -> 2.10), under 1,000 to whole units, from 1,000 up to three
// significant figures (NGN 3,412 -> 3,420). Then never below Paystack's minimum.
export function cleanChargeMinor(minor: number, currency: string): number {
  const units = minor / 100;
  let step: number;
  if (units < 10) step = 0.1;
  else if (units < 1000) step = 1;
  else step = 10 ** (Math.floor(Math.log10(units)) - 2);
  const rounded = Math.round(Math.ceil(Math.round(units / step * 1e6) / 1e6) * step * 100);
  return Math.max(rounded, MIN_MINOR[currency.toUpperCase()] ?? 0);
}

// The bump price (EUR cents from Admin) in the charge currency, or null without a rate.
export function chargeAmountMinor(eurCents: number, currency: string, rates: Record<string, number> | null): number | null {
  if (!rates) return null;
  const converted = convertMinorUnits(eurCents, "EUR", currency.toUpperCase(), rates);
  if (converted == null || !Number.isFinite(converted) || converted <= 0) return null;
  return cleanChargeMinor(converted, currency);
}

export type PaystackMetadata = { type: "listing_bump"; listing_id: string; profile_id: string };

export async function initializePaystack(opts: {
  email: string;
  amountMinor: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata: PaystackMetadata;
}): Promise<string | null> {
  const key = paystackSecret();
  if (!key) return null;
  try {
    const res = await fetch(`${API}/transaction/initialize`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: opts.email,
        amount: opts.amountMinor,
        currency: opts.currency,
        reference: opts.reference,
        callback_url: opts.callbackUrl,
        metadata: opts.metadata,
      }),
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.status || typeof json.data?.authorization_url !== "string") {
      console.error("Paystack initialize failed:", res.status, json?.message);
      return null;
    }
    return json.data.authorization_url;
  } catch (err) {
    console.error("Paystack initialize error:", err);
    return null;
  }
}

export type VerifiedPayment = { reference: string; amountMinor: number; currency: string; paidAt: Date; metadata: PaystackMetadata };

// A payment is only honoured for 12 hours after it was paid. bump_listing allows one bump per 24
// hours, so within that window a payment can bump an ad once, and an old reference replayed to
// the return URL later can't buy a second, free bump. (No table of used references needed.)
export const PAYMENT_WINDOW_MS = 12 * 60 * 60 * 1000;
export function withinPaymentWindow(paidAt: Date, now = Date.now()): boolean {
  const t = paidAt.getTime();
  return Number.isFinite(t) && now - t >= -5 * 60 * 1000 && now - t <= PAYMENT_WINDOW_MS;
}

// Asks Paystack itself about a reference -- never trust a redirect or a webhook body alone.
// Returns the payment only when it succeeded and carries our own metadata.
export async function verifyPaystack(reference: string): Promise<VerifiedPayment | null> {
  const key = paystackSecret();
  if (!key || !/^[A-Za-z0-9._=-]{1,100}$/.test(reference)) return null;
  try {
    const res = await fetch(`${API}/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    const json = await res.json().catch(() => null);
    const d = json?.data;
    if (!res.ok || !json?.status || d?.status !== "success") return null;
    const m = typeof d.metadata === "string" ? safeJson(d.metadata) : d.metadata;
    if (m?.type !== "listing_bump" || typeof m.listing_id !== "string" || typeof m.profile_id !== "string") return null;
    const paidAt = new Date(d.paid_at ?? d.paidAt ?? d.transaction_date);
    if (!withinPaymentWindow(paidAt)) return null;
    return { reference: d.reference, amountMinor: Number(d.amount), currency: String(d.currency), paidAt, metadata: { type: "listing_bump", listing_id: m.listing_id, profile_id: m.profile_id } };
  } catch (err) {
    console.error("Paystack verify error:", err);
    return null;
  }
}

function safeJson(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

// Paystack signs each webhook: x-paystack-signature = hex HMAC-SHA512 of the raw body, keyed with
// the secret key.
export function validPaystackSignature(rawBody: string, signature: string | null, key = paystackSecret()): boolean {
  if (!key || !signature) return false;
  const expected = crypto.createHmac("sha512", key).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Applies a verified bump. bump_listing (service-role only) refuses a second bump within 24 hours,
// so the return from Paystack and its webhook can both call this and the ad is bumped once.
// `bump` calls bump_listing with the service client: (id) => service.rpc("bump_listing", { p_listing_id: id }).
export async function fulfilPaystackBump(
  bump: (listingId: string) => PromiseLike<{ error: { message: string } | null }>,
  payment: VerifiedPayment,
): Promise<"bumped" | "already" | "failed"> {
  const { error } = await bump(payment.metadata.listing_id);
  if (!error) return "bumped";
  if (/already bumped/i.test(error.message)) return "already";
  console.error(`Paystack bump ${payment.reference} for listing ${payment.metadata.listing_id} failed:`, error.message);
  return "failed";
}
