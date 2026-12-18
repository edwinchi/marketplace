import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { callFreeTextModel, parseJsonResponse } from "@/lib/ai-text";
import { slugPath } from "@/lib/slug";

// Deliberately NOT a "use server" module. Everything exported from a "use server" file becomes a
// publicly POST-able Server Action endpoint, which is how translateListingForAllVisitors used to be
// reachable by anyone, unauthenticated, with an arbitrary title/description -- each call a real AI
// provider request. Living here, it's only callable from server code that imports it
// (createListing/updateListing in app/listings/actions.ts).

const LANGUAGE_NAMES: Record<string, string> = { fr: "French", nl: "Dutch", en: "English", ar: "Arabic", zh: "Simplified Chinese" };
export const SITE_LANGUAGES = ["en", "nl", "fr", "ar", "zh"] as const;

// Names a buyer has to find exactly as printed stay untranslated (found 2026-12-18: the textbook
// "A Pen Kills" became "Un stylo tue" and "Form 2" became "Classe de 4e" in French ad titles).
const KEEP_NAMES =
  "Never translate names: keep titles of books, films, music and courses, school class names (such as Form 1 or Lower Sixth), brand names, model names and numbers, sizes and prices exactly as written, including when they appear in the title.";

export function buildTranslationPrompt(title: string, description: string, targets: readonly string[]) {
  const langList = targets.map((l) => `"${l}" (${LANGUAGE_NAMES[l]})`).join(" and ");
  const exampleShape = Object.fromEntries(targets.map((l) => [l, { title: "translated title", description: "translated description" }]));
  return `Translate the following classifieds listing into ${langList}. Preserve any markdown formatting ("## " headers, "- " bullet points) exactly as structure, translating only the text. ${KEEP_NAMES} Respond with ONLY a JSON object keyed by language code, matching exactly this shape (no markdown fences, no commentary):
${JSON.stringify(exampleShape)}

Title: ${title}
Description:
"""
${description}
"""`;
}

export function translationRowsFromParsed(
  parsed: Record<string, { title?: string; description?: string }> | null,
  targets: readonly string[],
  listingId: string,
): { listing_id: string; language_code: string; title: string; description: string; slug: string; translation_status: "published"; translated_by: "ai" }[] {
  if (!parsed) return [];
  const rows = [];
  for (const lang of targets) {
    const entry = parsed[lang];
    if (!entry?.title || !entry?.description) continue; // skip a language the model dropped rather than failing the whole batch
    const title = entry.title.slice(0, 160);
    rows.push({
      listing_id: listingId,
      language_code: lang,
      title,
      description: entry.description,
      slug: slugPath(title, listingId),
      translation_status: "published" as const,
      translated_by: "ai" as const,
    });
  }
  return rows;
}

// Background, automatic version used by createListing/updateListing (see app/listings/actions.ts)
// -- deliberately NOT gated by isSellerProSubscriber(). Per explicit request, every posted listing
// should be translated regardless of the seller's subscription tier: this is a site-wide
// SEO/reach feature (a French- or Dutch-locale visitor should be able to read any real listing,
// not just ones from paying sellers), not a per-seller productivity perk the way the manual
// button (app/listings/translate-action.ts) still is. No rate limit either -- this runs once per
// real create/update (createListing itself is rate-limited), not on a clickable button.
// Sellers post in their own site language (the post-ad form is translated), so the language is
// detected rather than assumed: one free AI call names the language the ad is written in and
// translates it into every other site language. The listing's source_language is set to what was
// found (the ad page then never shows a "translation" into the language it was written in), and a
// translation row left over for that language is removed.
export function buildAutoTranslatePrompt(title: string, description: string) {
  const exampleShape = { source: "fr", ...Object.fromEntries(SITE_LANGUAGES.map((l) => [l, { title: "title in this language", description: "description in this language" }])) };
  return `This is a classifieds listing. First work out which language it is written in, as a two-letter ISO 639-1 code ("source"). Then give it in each of these languages: ${SITE_LANGUAGES.map((l) => `"${l}" (${LANGUAGE_NAMES[l]})`).join(", ")}. For the language it is already written in, return the text unchanged. Preserve any markdown formatting ("## " headers, "- " bullet points, **bold**) exactly as structure, translating only the text. ${KEEP_NAMES} Respond with ONLY a JSON object matching exactly this shape (no markdown fences, no commentary):
${JSON.stringify(exampleShape)}

Title: ${title}
Description:
"""
${description}
"""`;
}

export async function translateListingForAllVisitors(listingId: string, title: string, description: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { text, error } = await callFreeTextModel(buildAutoTranslatePrompt(title, description), 6000);
  if (error || !text) return { error: error ?? "Couldn't translate that listing." };

  const parsed = parseJsonResponse<{ source?: string } & Record<string, { title?: string; description?: string }>>(text);
  const source = typeof parsed?.source === "string" ? parsed.source.trim().toLowerCase().slice(0, 2) : "";
  const targets = SITE_LANGUAGES.filter((l) => l !== source);
  const rows = translationRowsFromParsed(parsed as Record<string, { title?: string; description?: string }> | null, targets, listingId);
  if (rows.length === 0) return { error: "Couldn't make sense of that translation." };

  if ((SITE_LANGUAGES as readonly string[]).includes(source)) {
    const service = createServiceClient();
    const { error: sourceError } = await service.from("listings").update({ source_language: source }).eq("id", listingId);
    if (sourceError) console.error(`Saving the source language of ${listingId} failed:`, sourceError.message);
    await service.from("listing_translations").delete().eq("listing_id", listingId).eq("language_code", source);
  }

  const { error: upsertError } = await supabase.from("listing_translations").upsert(rows);
  if (upsertError) return { error: upsertError.message };

  revalidatePath("/listings/[...slug]", "page");
  revalidatePath(`/listings/edit/${listingId}`);
  return { error: null };
}

// One listing into one site language, on demand: used by Listen (app/listings/listen-action.ts)
// so a visitor hears the description in the language they chose, and then also sees it in that
// language (the ad page shows any saved translation for the visitor's language). Saved once per
// listing and language. Ad text is public, so the free text models are fine here.
export async function translateListingInto(listingId: string, title: string, description: string, lang: string): Promise<{ title: string; description: string } | null> {
  if (!(SITE_LANGUAGES as readonly string[]).includes(lang)) return null;
  const prompt =
    buildTranslationPrompt(title, description, [lang]) +
    `\n\nIf the listing is already written in ${LANGUAGE_NAMES[lang]}, return it unchanged.`;
  const { text } = await callFreeTextModel(prompt, 3600);
  if (!text) return null;
  const rows = translationRowsFromParsed(parseJsonResponse<Record<string, { title?: string; description?: string }>>(text), [lang], listingId);
  if (!rows.length) return null;
  const { error } = await createServiceClient().from("listing_translations").upsert(rows);
  if (error) console.error(`Saving the ${lang} translation of ${listingId} failed:`, error.message);
  return { title: rows[0].title, description: rows[0].description };
}
