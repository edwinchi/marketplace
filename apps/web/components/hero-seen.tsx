"use client";

import { useEffect } from "react";
import { HERO_LAST_COOKIE } from "@/lib/hero-banner";

// Remembers which homepage photo was just shown, so the next visit or refresh picks another one
// (lib/hero-banner.ts). A plain, short-lived preference cookie: no personal data.
export function HeroSeen({ index }: { index: number }) {
  useEffect(() => {
    document.cookie = `${HERO_LAST_COOKIE}=${index}; path=/; max-age=2592000; samesite=lax`;
  }, [index]);
  return null;
}
