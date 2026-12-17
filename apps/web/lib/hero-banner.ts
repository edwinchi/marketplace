// The hero photo behind the homepage and every category page (components/hero-backdrop.tsx).
// Category pages and signed-out visitors (and search engines) always get HERO_BANNER, the flat-lay
// the owner picked on 2026-11-07.
export const HERO_BANNER = "/hero-banner-9.jpg";

// Homepage (owner, 2026-12-17): a different photo on every visit and refresh, never the same one
// twice in a row. Mostly items for sale, like the flat-lay: hero-banner-10..17 each take one of
// the flat-lays 1..8 (items on a cream background) and blend in one photo of a person buying or
// selling, African and European in turn. Free Unsplash License photos (unsplash.com/photos/<id>):
// 10 7hMq8FLMtBM market seller, 11 b93xqmwDOv0 shopping bags, 12 NbElTfYBBho banana market,
// 13 VtRXNeBpknA gift box, 14 8q_E7CvU5E0 shopping friends, 15 EgQFo9WzaP8 fruit stall (Spain),
// 16 O8SpYxOFnK8 Lagos, 17 kr_88BakygA market stall (Venice). hero-banner-1..8 are the bases.
// Each has a wide version and a tall phone version (-m) with the three people side by side in the
// top part, where a phone shows the photo behind the headline.
export const HERO_ROTATION = [9, 10, 11, 12, 13, 14, 15, 16, 17].map((n) => ({
  src: `/hero-banner-${n}.jpg`,
  mobileSrc: `/hero-banner-${n}-m.jpg`,
}));

// The browser remembers which one it showed last (components/hero-seen.tsx), so the next pick
// skips it. random(n) returns a whole number from 0 to n - 1.
export const HERO_LAST_COOKIE = "hero_last";

export function pickHeroIndex(last: number | null, random: (n: number) => number): number {
  const count = HERO_ROTATION.length;
  if (last === null || last < 0 || last >= count) return random(count);
  const i = random(count - 1);
  return i >= last ? i + 1 : i;
}
