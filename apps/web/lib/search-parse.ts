import { unstable_cache } from "next/cache";
import { geminiJson, isGeminiConfigured, type GeminiSchema } from "@/lib/gemini";

// Plain-language search (AI roadmap phase 3, docs/AI-ROADMAP.md): "cheap phone good battery under
// 80k Lagos" becomes category Phones, max price 80,000, city Lagos, keyword "phone". The results
// page shows what was understood, with a link to search the exact words instead, so the AI never
// hides results silently. Works in any language the buyer types, Pidgin included.

export type ParsedSearch = {
  keywords: string;
  categoryId: string | null;
  priceMin: number | null;
  priceMax: number | null;
  city: string | null;
  condition: string | null;
};

// Condition values the search filter knows (app/page.tsx CONDITIONS).
const CONDITIONS = ["new", "as_new", "good", "fair", "for_parts"];

// Only sentence-like searches go to the AI: a plain "iphone" or "sofa" stays a fast keyword search.
const CUES =
  /\b(under|below|less than|max(imum)?|cheap|budget|around|about|from|over|above|near|in|onder|tot|goedkoop|maximaal|moins de|pas cher|jusqu'?à|à|dans|wey|dey|for|with|good|new|used|tweedehands|nieuw|neuf|occasion)\b|\d+\s?k\b|\d{4,}/i;

export function shouldParseSearch(q: string): boolean {
  const words = q.trim().split(/\s+/).filter(Boolean);
  return words.length >= 3 || (words.length >= 2 && CUES.test(q));
}

function schemaFor(categoryLabels: string[]): GeminiSchema {
  return {
    type: "OBJECT",
    properties: {
      keywords: {
        type: "STRING",
        description:
          "The item the buyer wants, as 1-2 plain words that would appear in an ad title. If a brand or model is named, use it (e.g. 'Samsung', 'iPhone 13'); otherwise the item word in the buyer's language (e.g. 'phone', 'sofa', 'fiets'). No adjectives like cheap/good/new, no price, no place.",
      },
      category: { type: "STRING", format: "enum", enum: categoryLabels, nullable: true, description: "The one category the item belongs to, or null if unclear." },
      priceMin: { type: "NUMBER", nullable: true, description: "Lowest price the buyer named, in whole currency units. 80k = 80000. Null if none." },
      priceMax: { type: "NUMBER", nullable: true, description: "Highest price the buyer named, in whole currency units. 'under 80k' = 80000. Null if none. 'Cheap' alone is not a number: null." },
      city: {
        type: "STRING",
        nullable: true,
        description: "The city or town the buyer named, always in the Latin alphabet with its usual English spelling, even if they wrote it in Arabic or Chinese (e.g. 'Lagos', 'Cairo', 'Douala', 'Amsterdam'). Null if none named.",
      },
      condition: {
        type: "STRING",
        format: "enum",
        enum: CONDITIONS,
        nullable: true,
        description:
          "The condition of the whole item, only if the buyer explicitly asked for one: new, as_new (like new), good, fair, for_parts. Words about a part or feature ('good battery', 'good camera') are not a condition. 'Used' or 'fairly used' alone: null.",
      },
    },
    required: ["keywords", "category", "priceMin", "priceMax", "city", "condition"],
    propertyOrdering: ["keywords", "category", "priceMin", "priceMax", "city", "condition"],
  };
}

async function parseUncached(q: string, categories: { id: string; label: string }[]): Promise<ParsedSearch | null> {
  if (!isGeminiConfigured()) return null;
  const labels = categories.map((c) => c.label);
  const result = await geminiJson({
    prompt: `A buyer typed this into the search box of MarketitNow, a classifieds marketplace in Africa and Europe. They may write in English, French, Dutch, Arabic, Chinese or Nigerian Pidgin. Turn it into search filters. Never invent a filter the buyer didn't ask for.\n\nSearch: ${q.slice(0, 200)}`,
    images: [],
    schema: schemaFor(labels),
    maxTokens: 300,
  });
  // Thrown, not returned: unstable_cache keeps return values for a day, and a failed call must not
  // turn this search text into "no filters" until tomorrow.
  if (result.text == null) throw new Error("search parse failed");
  try {
    const raw = JSON.parse(result.text) as { keywords?: string; category?: string | null; priceMin?: number | null; priceMax?: number | null; city?: string | null; condition?: string | null };
    const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : null);
    return {
      keywords: (raw.keywords ?? "").trim().slice(0, 60),
      categoryId: categories.find((c) => c.label === raw.category)?.id ?? null,
      priceMin: num(raw.priceMin),
      priceMax: num(raw.priceMax),
      city: raw.city?.trim().slice(0, 60) || null,
      condition: raw.condition && CONDITIONS.includes(raw.condition) ? raw.condition : null,
    };
  } catch {
    return null;
  }
}

// The same search text gives the same filters, so popular searches cost one AI call a day.
const parseCached = unstable_cache(parseUncached, ["search-parse-v3"], { revalidate: 86400 });

export async function parseSearch(q: string, categories: { id: string; label: string }[]): Promise<ParsedSearch | null> {
  try {
    return await parseCached(q, categories);
  } catch {
    return null;
  }
}

// Did the AI find anything beyond keywords? Only then is the search turned into filters.
export function hasFilters(p: ParsedSearch | null): p is ParsedSearch {
  return !!p && !!(p.categoryId || p.priceMin || p.priceMax || p.city || p.condition);
}
