"use server";

import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { getCategoriesAndAttributes } from "@/lib/categories";
import { isAdminEmail } from "@/lib/admin";
import { parseJsonResponse } from "@/lib/ai-text";
import { rankCategories } from "@/lib/ai-category-pick";
import { buildAttributeGuessPrompt, resolveAttributeGuesses } from "@/lib/ai-attribute-guess";
import { MAX_ANALYSIS_PHOTOS, aiWritingLanguage } from "@/lib/ai-photo-analysis";
import { signAiAnalysis } from "@/lib/ai-analysis-token";
import { checkRateLimit } from "@/lib/rate-limit";
import { isAiFreePeriodActive } from "@/lib/ai-free-period";
import { PHOTO_LIMIT_WINDOW_SECONDS, photoBucket, photoDailyLimit } from "@/lib/ai-photo-limits";
import { geminiJson, isGeminiConfigured, GEMINI_VISION_MODEL, type GeminiSchema } from "@/lib/gemini";

export type PhotoAnalysis = {
  title: string;
  description: string;
  // Empty when no category could be matched: the title and description are still returned, and the
  // seller picks the category themselves.
  categoryId: string;
  categoryLabel: string;
  // Only present when the matched category has attributes a photo could plausibly inform, and the
  // model was confident enough about at least one of them -- see lib/ai-attribute-guess.ts.
  attributes?: Record<string, string | string[]>;
  // Signed copy of this analysis (lib/ai-analysis-token.ts), posted back with the listing form so
  // publishing records it in listing_ai_metadata. Null only if the server has no signing secret.
  analysisToken: string | null;
};

// usesLeft: photo drafts left today. freeLimit: today's limit (lib/ai-photo-limits.ts).
export type AnalyzePhotoResult = {
  data: PhotoAnalysis | null;
  error: string | null;
  usesLeft: number;
  freeLimit: number;
  unlimited: boolean;
};

// Today's limit for this account and how much of it is used. Free for every real seller, no
// lifetime cap (owner decision 2026-12-17): verified sellers and Seller Pro get a higher daily
// limit, admins none.
async function photoUsage(profileId: string, email: string | null | undefined) {
  const service = createServiceClient();
  const since = new Date(Date.now() - PHOTO_LIMIT_WINDOW_SECONDS * 1000).toISOString();
  const [{ data: row }, { count }] = await Promise.all([
    service.from("profiles").select("phone_verified, stripe_connect_charges_enabled, ai_subscription_status").eq("id", profileId).maybeSingle(),
    service.from("rate_limit_events").select("id", { count: "exact", head: true }).eq("bucket_key", photoBucket(profileId)).gte("created_at", since),
  ]);
  const limit = photoDailyLimit({
    isAdmin: isAdminEmail(email),
    verified: !!row?.phone_verified || !!row?.stripe_connect_charges_enabled,
    sellerPro: row?.ai_subscription_status === "active",
  });
  const used = count ?? 0;
  return { limit, unlimited: limit === null, usesLeft: limit === null ? 999 : Math.max(0, limit - used) };
}

// Exported so the listing pages (Server Components) can show "N left today" before the seller
// uploads anything -- a plain read, no AI call. Same shape as before for its callers.
export async function getAiUsageStatus(): Promise<{ usesLeft: number; freeLimit: number; effectiveLimit: number; unlimited: boolean; freePeriod: boolean }> {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) return { usesLeft: 0, freeLimit: 0, effectiveLimit: 0, unlimited: false, freePeriod: false };
  const u = await photoUsage(profile.id, user.email);
  // freePeriod still drives the plan cards on /my-account/ai-features (lib/ai-free-period.ts).
  return { usesLeft: u.usesLeft, freeLimit: u.limit ?? 0, effectiveLimit: u.limit ?? 0, unlimited: u.unlimited, freePeriod: isAiFreePeriodActive() };
}

// A failed AI call isn't the seller's fault, so it gives back the draft it took from today's limit.
async function refundPhotoUse(profileId: string) {
  const service = createServiceClient();
  const { data } = await service
    .from("rate_limit_events")
    .select("id")
    .eq("bucket_key", photoBucket(profileId))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data) await service.from("rate_limit_events").delete().eq("id", data.id);
}

// The answer for the first call. Gemini fills exactly these fields (lib/gemini.ts).
const DRAFT_SCHEMA: GeminiSchema = {
  type: "OBJECT",
  properties: {
    item: { type: "STRING", description: "What the item is, in 1-4 plain English words, e.g. 'paperback novel', 'backpack', 'city bike'. Empty if no sellable item is shown." },
    country: { type: "STRING", description: "English name of the country if the seller's extra details name a place (a city counts), otherwise empty." },
    title: { type: "STRING", description: "Short listing title in the seller's language, max 80 characters, no marketing fluff. Empty if no sellable item is shown." },
    description: { type: "STRING", description: "The draft description in the seller's language, in simple markdown, as described in the prompt." },
    isStockPhoto: {
      type: "BOOLEAN",
      description: "True only if the photo clearly looks like a manufacturer, shop or catalogue image (plain studio background, watermark, product render) rather than a real photo the seller took of their own item.",
    },
  },
  required: ["item", "country", "title", "description", "isStockPhoto"],
  propertyOrdering: ["item", "country", "title", "description", "isStockPhoto"],
};

// Photos go to Gemini only, on the paid tier (owner decision 2026-12-17, docs/AI-ROADMAP.md): first
// Google's own API with the schema above, then the same model through Google's OpenAI-compatible
// endpoint as a backup (the call photo autofill used before, confirmed working). Never to the free
// models on Groq, GitHub or OpenRouter: photos can show people, number plates or addresses.
async function callPhotoModel(prompt: string, images: { base64: string; mediaType: string }[], maxTokens: number, schema?: GeminiSchema) {
  const first = await geminiJson({ prompt, images, schema, maxTokens });
  if (first.text != null) return first;
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GOOGLE_AI_API_KEY}` },
      body: JSON.stringify({
        model: GEMINI_VISION_MODEL,
        max_tokens: maxTokens,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              ...images.map((img) => ({ type: "image_url", image_url: { url: `data:${img.mediaType};base64,${img.base64}` } })),
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) return { text: null, status: res.status, networkError: false } as const;
    const json = await res.json();
    const content = json?.choices?.[0]?.message?.content;
    const text: string = typeof content === "string" ? content : Array.isArray(content) ? content.map((p: { text?: string }) => p?.text ?? "").join("") : "";
    return text ? ({ text, model: `${GEMINI_VISION_MODEL} (compat)` } as const) : first;
  } catch {
    return { text: null, status: 0, networkError: true } as const;
  }
}

// Grounds the model to categories that actually exist and can be posted to (getCategoriesAndAttributes
// already filters to is_active + allows_listings leaf categories) — it picks a label verbatim from
// this real list rather than free-generating a category name, so there's no risk of it inventing a
// category that doesn't exist in the taxonomy.
export async function analyzeListingPhoto(images: { base64: string; mediaType: string }[], extraText?: string): Promise<AnalyzePhotoResult> {
  // Messages in the seller's language (messages/*.json, PostAd.errors).
  const te = await getTranslations("PostAd.errors");
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) return { data: null, error: te("signIn"), usesLeft: 0, freeLimit: 0, unlimited: false };

  const usage = await photoUsage(profile.id, user.email);
  const freeLimit = usage.limit ?? 0;
  const unlimited = usage.unlimited;
  if (!isGeminiConfigured()) return { data: null, error: te("notSetUp"), usesLeft: usage.usesLeft, freeLimit, unlimited };

  // Takes one draft from today's limit before the call, so parallel requests can't all slip past it.
  if (!unlimited && !(await checkRateLimit(photoBucket(profile.id), freeLimit, PHOTO_LIMIT_WINDOW_SECONDS))) {
    return { data: null, error: te("dailyCap"), usesLeft: 0, freeLimit, unlimited };
  }
  const usesLeftAfter = unlimited ? usage.usesLeft : Math.max(0, usage.usesLeft - 1);

  const { categoryOptions, attributesByCategory } = await getCategoriesAndAttributes();
  const photos = images.slice(0, MAX_ANALYSIS_PHOTOS);
  const writeIn = aiWritingLanguage(await getLocale());

  // Category is deliberately NOT asked for here anymore -- it used to be a third field the model
  // picked verbatim out of a ~210-item list, and a free-tier fallback model occasionally
  // hallucinated a plausible-looking but wrong pick from a list that long even when the
  // title/description came out right (confirmed live: a photo of a backpack got filed under Cars
  // -> SUVs and crossovers). Below, the category is instead chosen deterministically by embedding
  // this response's own title+description and finding the nearest real category by cosine
  // similarity (match_category_by_embedding, supabase/migrations/20260101007000_category_embeddings.sql)
  // -- a lookup against real categories can't invent one that doesn't exist, unlike free-form
  // generation. This also shrinks the prompt considerably, which was itself a real cost (the
  // category list used to be the dominant token cost here, enough on its own to tip a request over
  // OpenRouter's free-tier per-request cap regardless of image size, agents.md §12).
  const prompt = `You are helping a seller on MarketitNow, a classifieds marketplace, list an item from ${photos.length > 1 ? "photos" : "a photo"}.
Respond with ONLY a JSON object (no markdown fences, no commentary) with exactly these keys:
{"item": "what the item is, in 1-4 plain English words, e.g. 'paperback novel', 'backpack', 'city bike'", "country": "English name of the country if the seller's extra details name a place (a city counts), otherwise empty", "title": "short listing title in ${writeIn}, max 80 characters, no marketing fluff", "description": "a rich, structured draft description in ${writeIn}, in simple markdown -- see format below"}
Write the title and the whole description (section headers included) in ${writeIn}: that is the seller's language.

Description format (this is a draft the seller reviews and edits before anything publishes, so favor real, visible detail over filler):
- 2-3 short sections, each starting with its own "## " header naming one real, visible aspect of the item (what it's for, a standout feature, its finish/style, etc.) -- write real headers specific to this item, not generic labels like "Overview". A couple of engaging, honest sentences under each.
- Then a highlights section ("## Highlights", with the header written in ${writeIn}) with 4-6 short "- " bullet points of real, visible selling points.
- Mention visible condition or wear honestly if there is any.
- Write as the seller describing their own item to a buyer, never as someone describing a photo: no "shown in", "pictured", "the image/photo shows", "appears to be", "on a white/neutral background", "in profile". Say "Pink Nike running shoes, size on the label", not "A pink shoe shown on a neutral background".
- The first sentence under the first header is what buyers see on the ad card, so make it the single most useful thing about the item.
- Never invent measurements, technical specs, power ratings, model numbers, or box contents you can't actually see in the photo${photos.length > 1 ? "s" : ""} -- a specific number that isn't genuinely visible (on a label, tag, or the item itself) does not belong in the description at all. It's fine, and expected, to leave precise specs for the seller to add themselves.
${extraText?.trim() ? `\nThe seller also typed these extra details (use them, but the photo${photos.length > 1 ? "s" : ""} still take priority for anything visible): ${extraText.trim().slice(0, 500)}\n` : ""}
If the photo${photos.length > 1 ? "s don't" : " doesn't"} clearly show a sellable item, respond with {"item": "", "country": "", "title": "", "description": ""} instead.`;

  // Try each model in order, moving on to the next on ANY failure (rate limit, no credit, model
  // deprecated/unavailable, anything) -- see the fallback list's own comment above for why this
  // isn't narrowed to specific "retryable" statuses. Confirmed live that OpenRouter can deprecate a
  // free model out from under this list entirely (a 404, not a retryable-looking status), so this
  // tries every model regardless of why the previous one failed rather than stopping at the first
  // failure -- the only real cost of trying one more model is a small added latency.
  //
  // Was 500 -- too tight for the richer, multi-section description format below; the model was
  // visibly truncating mid-sentence on longer items before this bump.
  const result = await callPhotoModel(prompt, photos, 2048, DRAFT_SCHEMA);

  if (result.text == null) {
    if (!unlimited) await refundPhotoUse(profile.id);
    if (result.networkError) return { data: null, error: te("network"), usesLeft: usage.usesLeft, freeLimit, unlimited };
    if (result.status === 429) return { data: null, error: te("busy"), usesLeft: usage.usesLeft, freeLimit, unlimited };
    return { data: null, error: te("failed", { status: result.status }), usesLeft: usage.usesLeft, freeLimit, unlimited };
  }
  // Counts the use for the admin dashboard's "AI photo analyses used" (no limit applied there).
  await createServiceClient().rpc("reserve_ai_photo_analysis_use", { p_profile_id: profile.id, p_effective_limit: 0, p_unlimited: true });

  const parsed = parseJsonResponse<{ item?: string; country?: string; title?: string; description?: string; isStockPhoto?: boolean }>(result.text);
  if (!parsed) {
    return { data: null, error: te("unclear"), usesLeft: usesLeftAfter, freeLimit, unlimited };
  }

  if (!parsed.title) {
    return { data: null, error: te("noItem"), usesLeft: usesLeftAfter, freeLimit, unlimited };
  }

  // Category: a shortlist of real categories by embedding, then a text model picks one from that
  // list (lib/ai-category-pick.ts). The "item" phrase keeps a place or brand named in the
  // description from winning over what the item actually is.
  const item = typeof parsed.item === "string" ? parsed.item.trim().slice(0, 60) : "";
  const country = typeof parsed.country === "string" ? parsed.country.trim().slice(0, 60) : "";
  const ranked = await rankCategories({ title: parsed.title, description: parsed.description ?? "", item: item || null, country: country || null });
  const matched = ranked.map((id) => categoryOptions.find((c) => c.id === id)).find((c) => c !== undefined);

  // Second pass, same photos: the category (and so its attribute list) is only known now, so this
  // can't be folded into the first call above. Best-effort only -- an already-reserved use isn't
  // refunded for a failure here, since the seller still got a usable title/description/category out
  // of it either way; the attribute guesses are a bonus on top, not the thing being paid for.
  let attributes: Record<string, string | string[]> | undefined;
  const categoryAttributes = matched ? (attributesByCategory[matched.id] ?? []) : [];
  const attributePrompt = buildAttributeGuessPrompt(categoryAttributes);
  if (attributePrompt) {
    const fullAttributePrompt = extraText?.trim() ? `${attributePrompt}\n\nThe seller's own notes: ${extraText.trim().slice(0, 500)}` : attributePrompt;
    const attributeResult = await callPhotoModel(fullAttributePrompt, photos, 800);
    if (attributeResult.text != null) {
      const parsedAttributes = parseJsonResponse<Record<string, unknown>>(attributeResult.text);
      if (parsedAttributes) {
        const resolved = resolveAttributeGuesses(parsedAttributes, categoryAttributes);
        if (Object.keys(resolved).length > 0) attributes = resolved;
      }
    }
  }

  const title = parsed.title.slice(0, 80);
  const description = parsed.description ?? "";
  const analysisToken = signAiAnalysis({
    profileId: profile.id,
    issuedAt: Date.now(),
    model: result.model || null,
    title,
    description,
    categoryId: matched?.id ?? "",
    categoryLabel: matched?.label ?? "",
    attributes,
    // Checked when the ad is published (lib/listing-checks.ts): a stock photo goes to the admin queue.
    stockPhoto: parsed.isStockPhoto === true,
  });

  return {
    // No category match no longer throws the AI's title and description away: they're returned and
    // the seller chooses the category below.
    data: { title, description, categoryId: matched?.id ?? "", categoryLabel: matched?.label ?? "", attributes, analysisToken },
    error: null,
    usesLeft: usesLeftAfter,
    freeLimit,
    unlimited,
  };
}
