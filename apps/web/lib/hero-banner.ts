// The hero photo behind the homepage and every category page (components/hero-backdrop.tsx).
// Category pages and signed-out visitors (and search engines) always get HERO_BANNER, the flat-lay
// the owner picked on 2026-11-07.
export const HERO_BANNER = "/hero-banner-9.jpg";

// Homepage, signed in (owner, 2026-12-17): a different photo each time someone signs in, from
// these nine: the flat-lay plus eight scenes of people buying, selling and receiving things. Each
// scene blends three photos (always African and European people together) that fade into one
// another, softened with a cream wash so they sit like the flat-lay. Free Unsplash License photos
// (unsplash.com/photos/<id>): 7hMq8FLMtBM market seller, NbElTfYBBho Uganda market, O8SpYxOFnK8
// Lagos, zh6Qq0w_5GU paying by phone, DgCPTkDqhHg, _t15AWPJNmg, 8q_E7CvU5E0 shopping friends,
// VtRXNeBpknA gift, b93xqmwDOv0 shopping, ByuDZsS8VvM selfie, 8gAbl776pc0 mixed group.
// hero-banner-1..8 (older flat-lays) stay in public/ but are no longer shown.
export const HERO_ROTATION = [
  "/hero-banner-9.jpg",
  "/hero-banner-10.jpg",
  "/hero-banner-11.jpg",
  "/hero-banner-12.jpg",
  "/hero-banner-13.jpg",
  "/hero-banner-14.jpg",
  "/hero-banner-15.jpg",
  "/hero-banner-16.jpg",
  "/hero-banner-17.jpg",
] as const;

// Picked from the moment of the user's last sign-in, which changes on every sign-in and stays the
// same in between: no database field or cookie needed, and the photo doesn't jump on every click.
export function heroBannerFor(lastSignInAt: string | null | undefined): string {
  if (!lastSignInAt) return HERO_BANNER;
  let h = 0;
  for (const c of lastSignInAt) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HERO_ROTATION[h % HERO_ROTATION.length];
}
