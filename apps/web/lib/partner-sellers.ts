// Accounts the owner runs to post ads on behalf of others (owner, 2026-12-18: the official
// textbook list, posted for the authors).
export const PARTNER_SELLER_USERNAMES = new Set(["marketitnow-books"]);

// Their ads show the title exactly as posted in every language (owner, 2026-12-18): a book is
// known by its printed title, so only the description is translated.
export function keepsOriginalTitle(sellerUsername: string | null | undefined): boolean {
  return !!sellerUsername && PARTNER_SELLER_USERNAMES.has(sellerUsername);
}

// A buy link as stored: a full https URL, or null for anything else.
export function cleanBuyUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" && url.hostname.includes(".") ? url.toString() : null;
  } catch {
    return null;
  }
}

// The "Buy it at …" link of an ad (listings.metadata.buy_url), or null. Every seller can set one
// on Settings > Buy links (owner, 2026-12-20); users can't write metadata themselves, so it is
// only ever written there, after the checks in cleanBuyUrl. https only.
export function listingBuyUrl(metadata: unknown): string | null {
  const raw = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>).buy_url : null;
  return cleanBuyUrl(raw);
}
