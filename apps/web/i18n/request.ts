import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { getDisabledLocales } from "@/lib/language-settings";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, pickFirstVisitLocale, type Locale } from "@/lib/locale-detect";
export { DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale };
export const LOCALE_COOKIE = "afrodeals_locale";

// First visit only (no cookie yet): see lib/locale-detect.ts for the rules. Once a visitor has a
// saved preference (detected here or picked in the language switcher), requests read the cookie.
async function detectLocale(): Promise<Locale> {
  const headersList = await headers();
  return pickFirstVisitLocale(headersList.get("accept-language"), headersList.get("x-vercel-ip-country"));
}
// Matches the languages table's own direction column (see supabase/migrations/20260101000000_core.sql)
// -- kept here rather than queried per-request since SUPPORTED_LOCALES itself is already a fixed,
// compile-time list for this cookie-based (non-URL-prefixed) locale system.
const RTL_LOCALES: ReadonlySet<string> = new Set(["ar"]);
export function isRtlLocale(locale: string): boolean {
  return RTL_LOCALES.has(locale);
}

// Cookie-based locale, deliberately not URL-prefixed (no [locale] segment) — this app already has
// ~100 real routes under app/, and moving every one of them under app/[locale]/ would be a huge,
// risky restructuring for what a cookie handles just as well. See agents.md notes on this tradeoff.
export default getRequestConfig(async () => {
  const [cookieStore, disabledLocales] = await Promise.all([cookies(), getDisabledLocales()]);
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value;

  let locale: Locale;
  if (cookieLocale && SUPPORTED_LOCALES.includes(cookieLocale as Locale) && !disabledLocales.has(cookieLocale)) {
    locale = cookieLocale as Locale;
  } else {
    // No saved preference yet (first visit, or the language switcher was never used) -- detect
    // from the browser/location instead of silently defaulting to English.
    const detected = await detectLocale();
    // A locale an admin has since disabled (see language_settings) falls back the same way an
    // unsupported one always has -- a visitor who picked/was detected into it before it was
    // turned off shouldn't get stuck seeing it; they just silently see English again, no error.
    locale = disabledLocales.has(detected) ? DEFAULT_LOCALE : detected;
  }

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
