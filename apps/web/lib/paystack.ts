import crypto from "node:crypto";
import { convertMinorUnits } from "@/lib/money";
import type { createServiceClient } from "@/lib/supabase/service";

// Paystack (owner, 2026-12-20: "paystack payments for bumps in Africa and Europe", then "move
// homepage placement and boosts to paystack too"): bumps, homepage placement, Plus/Premium boosts. Paystack has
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

export type PaidFeature = "listing_bump" | "homepage_placement" | "listing_tier_upgrade";
export type PaystackMetadata = { type: PaidFeature; listing_id: string; profile_id: string; tier?: "plus" | "premium" };

// Parses the metadata Paystack hands back; only our own three features pass.
export function parseMetadata(raw: unknown): PaystackMetadata | null {
  const m = (typeof raw === "string" ? safeJson(raw) : raw) as Record<string, unknown> | null;
  if (!m || typeof m.listing_id !== "string" || typeof m.profile_id !== "string") return null;
  if (m.type === "listing_bump" || m.type === "homepage_placement") return { type: m.type, listing_id: m.listing_id, profile_id: m.profile_id };
  if (m.type === "listing_tier_upgrade" && (m.tier === "plus" || m.tier === "premium")) {
    return { type: m.type, listing_id: m.listing_id, profile_id: m.profile_id, tier: m.tier };
  }
  return null;
}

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

// One call for every paid feature: picks the currency, converts the EUR price from Admin and opens
// a Paystack payment. Returns Paystack's payment page URL, or null (not configured, no rate, or
// Paystack refused). Nothing is applied here: only after Paystack confirms (fulfilPaystackPayment).
export async function startPaystackPayment(opts: {
  email: string | null | undefined;
  profileId: string;
  listingId: string;
  listingCurrency: string | null | undefined;
  eurCents: number;
  type: PaidFeature;
  tier?: "plus" | "premium";
  origin: string;
  rates: Record<string, number> | null;
}): Promise<string | null> {
  if (!paystackSecret()) return null;
  const currency = chargeCurrency(opts.listingCurrency ?? "EUR", paystackCurrencies());
  const amountMinor = chargeAmountMinor(opts.eurCents, currency, opts.rates);
  if (!amountMinor) return null;
  const prefix = opts.type === "listing_bump" ? "bump" : opts.type === "homepage_placement" ? "home" : "boost";
  return initializePaystack({
    // Paystack needs an email; accounts made with a phone number have none.
    email: opts.email || `seller-${opts.profileId}@users.marketitnow.net`,
    amountMinor,
    currency,
    reference: `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`,
    callbackUrl: `${opts.origin}/api/paystack/callback`,
    metadata: { type: opts.type, listing_id: opts.listingId, profile_id: opts.profileId, ...(opts.tier ? { tier: opts.tier } : {}) },
  });
}

export type VerifiedPayment = { reference: string; amountMinor: number; currency: string; metadata: PaystackMetadata };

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
    if (!res.ok || !json?.status || d?.status !== "success" || d.reference !== reference) return null;
    const metadata = parseMetadata(d.metadata);
    if (!metadata) return null;
    return { reference: d.reference, amountMinor: Number(d.amount), currency: String(d.currency), metadata };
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

// What fulfilment needs from the database; paystackStore() is the real one (service role).
export type PaystackStore = {
  claim(reference: string): Promise<"new" | "used" | "error">;
  release(reference: string): Promise<void>;
  apply(m: PaystackMetadata): Promise<string | null>; // error message, or null when applied
};

// Each payment reference is recorded once in stripe_webhook_events (the existing dedupe table,
// id text primary key) as "paystack:<reference>". The seller's return and Paystack's webhook both
// arrive, and webhooks are retried: the unique key makes sure a payment is applied exactly once
// (homepage placement adds 3 days each time, so this matters), and an old reference replayed later
// does nothing.
export function paystackStore(supabase: ReturnType<typeof createServiceClient>): PaystackStore {
  return {
    async claim(reference) {
      const { error } = await supabase.from("stripe_webhook_events").insert({ id: `paystack:${reference}` });
      if (!error) return "new";
      return error.code === "23505" ? "used" : "error";
    },
    async release(reference) {
      await supabase.from("stripe_webhook_events").delete().eq("id", `paystack:${reference}`);
    },
    async apply(m) {
      if (m.type === "listing_bump") return (await supabase.rpc("bump_listing", { p_listing_id: m.listing_id })).error?.message ?? null;
      if (m.type === "homepage_placement") return (await supabase.rpc("extend_homepage_placement", { p_listing_id: m.listing_id })).error?.message ?? null;
      const { error } = await supabase.from("listings").update({ boost_rank: m.tier === "premium" ? 2 : 1, boost_until: null }).eq("id", m.listing_id);
      return error?.message ?? null;
    },
  };
}

// Applies a verified payment once. "failed" releases the reference again, so Paystack's next
// webhook retry can try once more (same pattern as the Stripe webhook).
export async function fulfilPaystackPayment(store: PaystackStore, payment: VerifiedPayment): Promise<"applied" | "already" | "failed"> {
  const claim = await store.claim(payment.reference);
  if (claim === "used") return "already";
  if (claim === "error") return "failed";
  const error = await store.apply(payment.metadata);
  if (!error) return "applied";
  await store.release(payment.reference);
  console.error(`Paystack ${payment.metadata.type} ${payment.reference} for listing ${payment.metadata.listing_id} failed:`, error);
  return "failed";
}
