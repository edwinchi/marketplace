// Shared between app/listings/new/analyze-photo-action.ts (server-side, authoritative -- images
// beyond this count are simply dropped there) and components/listings/new-listing-step1.tsx
// (client-side, to stop offering the "Add more" photo tile once the cap is reached). Matches the
// reference this feature was modeled on.
export const MAX_ANALYSIS_PHOTOS = 3;

// The seller's site language, for the AI-written title and description (2026-12-14: without this the
// models wrote English for every seller, confirmed live in nl/fr/ar/zh). Unknown codes fall back to English.
const AI_WRITING_LANGUAGES: Record<string, string> = { en: "English", nl: "Dutch", fr: "French", ar: "Arabic", zh: "Simplified Chinese" };
export function aiWritingLanguage(locale: string | null | undefined): string {
  return AI_WRITING_LANGUAGES[(locale ?? "").slice(0, 2).toLowerCase()] ?? "English";
}
