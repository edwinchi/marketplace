// First-visit language detection, kept free of Next.js imports so it can be unit-tested
// (tests/locale-detect.test.ts). i18n/request.ts uses it when there's no saved language cookie.
export const SUPPORTED_LOCALES = ["en", "fr", "ar", "zh", "nl"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

// Countries where a supported non-English language is the practical majority/official language --
// used as a fallback signal only when the browser's own Accept-Language header doesn't clearly
// name one of our supported locales. Deliberately short and conservative.
export const COUNTRY_TO_LOCALE: Record<string, Locale> = {
  FR: "fr",
  BE: "fr",
  NL: "nl",
  CN: "zh",
  TW: "zh",
  HK: "zh",
  MO: "zh",
  SG: "zh",
  SA: "ar",
  AE: "ar",
  EG: "ar",
  MA: "ar",
  DZ: "ar",
  TN: "ar",
  IQ: "ar",
  JO: "ar",
  KW: "ar",
  QA: "ar",
  BH: "ar",
  OM: "ar",
  LB: "ar",
  LY: "ar",
  SD: "ar",
  YE: "ar",
  SY: "ar",
  PS: "ar",
};

// French-speaking African countries where phones very often ship set to English even though
// people read French day to day. Here French wins over an English (or missing) device language;
// any other supported language the device asks for (Arabic, say) is still respected, and the
// language switcher's saved choice always wins over all of this. Cameroon is officially bilingual
// (English-speaking regions), so it's left out on purpose.
export const FRENCH_FIRST_COUNTRIES: ReadonlySet<string> = new Set([
  "BF", "BJ", "CI", "ML", "NE", "SN", "TG", "GN", "GA", "CG", "CD", "TD", "CF", "MG", "BI", "KM", "DJ",
]);

// Parses an Accept-Language header ("fr-FR,fr;q=0.9,en;q=0.8") in the browser's own stated
// preference order and returns the first tag whose base language (before any "-REGION" suffix)
// matches one of our supported locales.
export function localeFromAcceptLanguage(header: string | null): Locale | null {
  if (!header) return null;
  const tags = header
    .split(",")
    .map((part) => {
      const [tag, qPart] = part.trim().split(";q=");
      return { base: tag.trim().toLowerCase().split("-")[0], q: qPart ? parseFloat(qPart) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { base } of tags) {
    if ((SUPPORTED_LOCALES as readonly string[]).includes(base)) return base as Locale;
  }
  return null;
}

// The device's language first, then the visitor's country (Vercel's edge geo header) -- except in
// FRENCH_FIRST_COUNTRIES, where English or nothing from the device means French.
export function pickFirstVisitLocale(acceptLanguage: string | null, country: string | null): Locale {
  const fromDevice = localeFromAcceptLanguage(acceptLanguage);
  const cc = country?.toUpperCase() ?? "";
  if (FRENCH_FIRST_COUNTRIES.has(cc) && (fromDevice === null || fromDevice === "en")) return "fr";
  if (fromDevice) return fromDevice;
  return COUNTRY_TO_LOCALE[cc] ?? DEFAULT_LOCALE;
}
