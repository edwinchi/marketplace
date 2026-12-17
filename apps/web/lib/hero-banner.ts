// The hero photo behind the homepage and every category page (components/hero-backdrop.tsx).
// Category pages and signed-out visitors (and search engines) always get HERO_BANNER, the flat-lay
// the owner picked on 2026-11-07.
export const HERO_BANNER = "/hero-banner-9.jpg";

// Homepage, signed in (owner, 2026-12-17): a different photo each time someone signs in, from
// these nine. HERO_BANNER stays in the set. To change the set, replace files here; nothing else
// needs to change.
export const HERO_ROTATION = [
  "/hero-banner-9.jpg",
  "/hero-banner-1.jpg",
  "/hero-banner-2.jpg",
  "/hero-banner-3.jpg",
  "/hero-banner-4.jpg",
  "/hero-banner-5.jpg",
  "/hero-banner-6.jpg",
  "/hero-banner-7.jpg",
  "/hero-banner-8.jpg",
] as const;

// Picked from the moment of the user's last sign-in, which changes on every sign-in and stays the
// same in between: no database field or cookie needed, and the photo doesn't jump on every click.
export function heroBannerFor(lastSignInAt: string | null | undefined): string {
  if (!lastSignInAt) return HERO_BANNER;
  let h = 0;
  for (const c of lastSignInAt) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HERO_ROTATION[h % HERO_ROTATION.length];
}
