// Accounts the owner runs to post ads on behalf of others (owner, 2026-12-18: the official
// textbook list, posted for the authors). Only their ads may carry an outside "buy here" link
// (listings.metadata.buy_url, set with the service key): any user can write their own listing's
// metadata, so a link from anyone else is ignored rather than shown.
export const PARTNER_SELLER_USERNAMES = new Set(["marketitnow-books"]);

// Their ads show the title exactly as posted in every language (owner, 2026-12-18): a book is
// known by its printed title, so only the description is translated.
export function keepsOriginalTitle(sellerUsername: string | null | undefined): boolean {
  return !!sellerUsername && PARTNER_SELLER_USERNAMES.has(sellerUsername);
}

export function isPartnerSeller(sellerUsername: string | null | undefined): boolean {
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

// The buy link of a partner seller's ad, or null. https only.
export function partnerBuyUrl(sellerUsername: string | null | undefined, metadata: unknown): string | null {
  if (!isPartnerSeller(sellerUsername)) return null;
  const raw = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>).buy_url : null;
  return cleanBuyUrl(raw);
}
