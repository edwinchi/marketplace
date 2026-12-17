"use server";

import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getCanListen } from "@/app/actions/get-can-listen";
import { checkRateLimit } from "@/lib/rate-limit";
import { translateListingInto } from "@/lib/listing-auto-translate";
import { speakableText } from "@/lib/speech";

export type ListingSpeech = { text: string; lang: string; translatedNow: boolean } | null;

// What Listen reads on an ad: the description in the visitor's chosen site language. A saved
// translation if there is one; otherwise it's translated once now and saved, so the ad page shows
// it in that language from then on too. Falls back to the original text if translating fails.
export async function getListingSpeech(listingId: string): Promise<ListingSpeech> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile || !(await getCanListen())) return null;
  const locale = (await getLocale()).slice(0, 2);

  // The visitor's own client: only ads they may see (active, or their own).
  const { data: listing } = await (await createClient()).from("listings").select("id, title, description").eq("id", listingId).maybeSingle();
  if (!listing) return null;

  const { data: saved } = await createServiceClient()
    .from("listing_translations")
    .select("title, description")
    .eq("listing_id", listingId)
    .eq("language_code", locale)
    .maybeSingle();
  if (saved?.description) return { text: forSpeech(saved.title, saved.description), lang: locale, translatedNow: false };

  // A new translation is an AI call: limited per account, so a script can't run up costs.
  if (await checkRateLimit(`listen-translate:${profile.id}`, 30, 3600)) {
    const made = await translateListingInto(listing.id, listing.title, listing.description, locale);
    if (made) {
      revalidatePath("/listings/[...slug]", "page");
      return { text: forSpeech(made.title, made.description), lang: locale, translatedNow: true };
    }
  }
  return { text: forSpeech(listing.title, listing.description), lang: locale, translatedNow: false };
}

// Markdown is stripped per part: joined first, the description's opening "## " would no longer be
// at the start of a line and would be read out.
function forSpeech(title: string, description: string): string {
  return `${speakableText(title)}. ${speakableText(description)}`;
}
