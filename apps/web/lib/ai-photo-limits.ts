// Photo autofill is free for every real seller (owner decision 2026-12-17, docs/AI-ROADMAP.md):
// no lifetime cap, just a quiet daily limit against scripted abuse. Verified sellers (phone checked
// by SMS code, or ID checked by Stripe) and Seller Pro get a higher one; admins none.
export const PHOTO_DAILY_LIMIT = 25;
export const PHOTO_DAILY_LIMIT_TRUSTED = 60;
export const PHOTO_LIMIT_WINDOW_SECONDS = 24 * 60 * 60;

export function photoDailyLimit(who: { isAdmin: boolean; verified: boolean; sellerPro: boolean }): number | null {
  if (who.isAdmin) return null;
  return who.verified || who.sellerPro ? PHOTO_DAILY_LIMIT_TRUSTED : PHOTO_DAILY_LIMIT;
}

export function photoBucket(profileId: string): string {
  return `photo-analysis:${profileId}`;
}
