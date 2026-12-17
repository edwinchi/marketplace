import sharp from "sharp";
import { createServiceClient } from "@/lib/supabase/service";
import { verifyAiAnalysis } from "@/lib/ai-analysis-token";

// Checks before an ad goes live (AI roadmap phase 2, owner decisions 2026-12-17,
// docs/AI-ROADMAP.md, migration 20260101011500). Mostly plain rules, no AI: a price far below the
// normal price, a photo reused from another seller's ad, payment lures in the text, and a stock
// photo spotted by the AI photo draft.

// Normal price = middle price of at least this many similar active ads (same category and
// currency). With fewer, there's no honest "normal", so no price check at all.
export const MIN_COMPARABLE_ADS = 5;
// More than 50% below normal: held for review if the seller isn't verified.
export const HOLD_BELOW_RATIO = 0.5;
// 25% or more below normal: a note for buyers on the ad.
export const NOTE_BELOW_RATIO = 0.75;
// Photos this many bits apart (of 64) or fewer count as the same photo.
export const PHOTO_MATCH_BITS = 6;

export type CheckReason = "price_far_below" | "price_below" | "photo_reused" | "payment_lure" | "stock_photo";

// Payment lures: asking for money outside the platform in ways buyers can't get back. Strong
// phrases only: a plain "deposit" is normal for rentals, so it doesn't count on its own.
const LURE_PATTERNS: RegExp[] = [
  /\b(bitcoin|btc|usdt|tether|ethereum|crypto(currency)?|binance pay)\b/i,
  /\b(gift ?cards?|itunes cards?|steam cards?|google play cards?|amazon cards?)\b/i,
  /\b(western union|moneygram|world ?remit)\b/i,
  /\b(advance fee|pay (a |the )?deposit (first|before)|deposit (first|before (viewing|delivery|seeing))|pay(ment)? (first|before (viewing|delivery|seeing|you see)))\b/i,
  /\b(carte[s]? cadeau|paiement (d'avance|avant (livraison|de voir)))\b/i,
  /\b(cadeaukaart(en)?|vooruitbetal(en|ing))\b/i,
  // Wallet addresses: Bitcoin, Ethereum-style, Tron (USDT TRC20).
  /\b(bc1[a-z0-9]{25,59}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/,
  /\b0x[a-fA-F0-9]{40}\b/,
  /\bT[1-9A-HJ-NP-Za-km-z]{33}\b/,
];

export function hasPaymentLure(text: string): boolean {
  return LURE_PATTERNS.some((re) => re.test(text));
}

// Price compared with the middle price of similar ads; null when there are too few to say.
export function priceRatio(priceMinor: number | null, comparablePrices: number[]): number | null {
  if (!priceMinor || priceMinor <= 0) return null;
  const prices = comparablePrices.filter((p) => p > 0).sort((a, b) => a - b);
  if (prices.length < MIN_COMPARABLE_ADS) return null;
  const mid = prices.length % 2 ? prices[(prices.length - 1) / 2] : (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2;
  return mid > 0 ? priceMinor / mid : null;
}

export type CheckDecision = { hold: boolean; priceNote: boolean; reasons: CheckReason[]; flag: boolean };

// The owner's rule: serious signals hold an unverified seller's ad; a verified seller's ad goes
// live, with the buyer note for a low price, and anything serious still goes to the admin queue.
export function decideChecks(input: { ratio: number | null; verified: boolean; photoReused: boolean; paymentLure: boolean; stockPhoto: boolean }): CheckDecision {
  const reasons: CheckReason[] = [];
  const farBelow = input.ratio !== null && input.ratio < HOLD_BELOW_RATIO;
  const below = input.ratio !== null && input.ratio < NOTE_BELOW_RATIO;
  if (farBelow) reasons.push("price_far_below");
  else if (below) reasons.push("price_below");
  if (input.photoReused) reasons.push("photo_reused");
  if (input.paymentLure) reasons.push("payment_lure");
  if (input.stockPhoto) reasons.push("stock_photo");
  const hold = !input.verified && (farBelow || input.photoReused || input.paymentLure);
  const flag = reasons.some((r) => r !== "price_below");
  return { hold, priceNote: below, reasons, flag };
}

// 64-bit difference hash: shrink to 9x8 grey pixels and compare each pixel with its right-hand
// neighbour. Survives resizing, recompression and small edits; returned as a signed 64-bit
// string, as Postgres stores bigint. Null if the image can't be read (e.g. HEIC without support).
export async function photoFingerprint(file: Blob): Promise<string | null> {
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const { data } = await sharp(buf).rotate().grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
    let hash = BigInt(0);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        hash = (hash << BigInt(1)) | (data[y * 9 + x] < data[y * 9 + x + 1] ? BigInt(1) : BigInt(0));
      }
    }
    return BigInt.asIntN(64, hash).toString();
  } catch {
    return null;
  }
}

// Runs every check for an ad and applies the result: held ads get status 'held' and go to the
// admin queue (moderation_status 'flagged'); the low-price note is stored for the ad page. Returns
// the decision so createListing can skip "new ad" notifications for a held ad.
export async function runListingChecks(opts: { listingId: string; sellerId: string; aiToken?: FormDataEntryValue | null }): Promise<CheckDecision | null> {
  const service = createServiceClient();
  const { data: listing } = await service
    .from("listings")
    .select("id, status, title, description, price_minor, currency_code, category_id, check_reasons")
    .eq("id", opts.listingId)
    .eq("seller_id", opts.sellerId)
    .maybeSingle();
  if (!listing || (listing.status !== "active" && listing.status !== "held")) return null;

  const [{ data: seller }, { data: comparables }, { data: matches }] = await Promise.all([
    service.from("profiles").select("phone_verified, stripe_connect_charges_enabled").eq("id", opts.sellerId).maybeSingle(),
    service
      .from("listings")
      .select("price_minor")
      .eq("category_id", listing.category_id)
      .eq("currency_code", listing.currency_code)
      .eq("status", "active")
      .neq("id", listing.id)
      .gt("price_minor", 0)
      .limit(300),
    service.rpc("find_reused_photos", { p_listing: listing.id, p_max_distance: PHOTO_MATCH_BITS }),
  ]);
  const photoReused = Array.isArray(matches) && matches.length > 0;
  const token = typeof opts.aiToken === "string" && opts.aiToken ? verifyAiAnalysis(opts.aiToken, opts.sellerId) : null;

  const decision = decideChecks({
    ratio: priceRatio(listing.price_minor, (comparables ?? []).map((c) => c.price_minor ?? 0)),
    verified: !!seller?.phone_verified || !!seller?.stripe_connect_charges_enabled,
    photoReused,
    paymentLure: hasPaymentLure(`${listing.title}\n${listing.description}`),
    stockPhoto: !!token?.stockPhoto,
  });

  const update: { check_reasons: string[]; price_check: string | null; moderation_status?: string; status?: string } = {
    check_reasons: decision.reasons,
    price_check: decision.priceNote ? "below_average" : null,
  };
  if (decision.flag) update.moderation_status = "flagged";
  // Only a live ad becomes held here; a held ad stays held until an admin or a phone check frees it.
  // A reason the ad already had doesn't hold it again: an ad an admin approved stays live when
  // the seller fixes a typo, and only something new (a lower price, a new photo, new text) counts.
  const before = new Set(listing.check_reasons ?? []);
  const newSerious = decision.reasons.some((r) => r !== "price_below" && r !== "stock_photo" && !before.has(r));
  if (decision.hold && newSerious && listing.status === "active") update.status = "held";
  await service.from("listings").update(update).eq("id", listing.id);
  return decision;
}

// Saves fingerprints for photos just uploaded (listing_media has no client grant for phash).
export async function saveFingerprints(listingId: string, items: { path: string; file: Blob }[]) {
  if (!items.length) return;
  const service = createServiceClient();
  await Promise.all(
    items.map(async ({ path, file }) => {
      const phash = await photoFingerprint(file);
      // Sent as a string: PostgREST casts it to bigint without the JSON-number precision loss.
      if (phash) await service.from("listing_media").update({ phash: phash as unknown as number }).eq("listing_id", listingId).eq("storage_key", path);
    }),
  );
}

// After a seller confirmed their phone: their held ads go live (verified sellers are trusted under
// the owner's rule); anything serious stays in the admin queue as flagged.
export async function releaseHeldListingsForSeller(sellerId: string): Promise<number> {
  const { data } = await createServiceClient().from("listings").update({ status: "active" }).eq("seller_id", sellerId).eq("status", "held").select("id");
  return (data ?? []).length;
}
