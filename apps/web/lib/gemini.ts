// Google's own Gemini API (generateContent), used for photo autofill. Unlike the OpenAI-compatible
// endpoint in lib/ai-providers.ts, it takes a response schema, so the answer is always valid JSON
// in the shape asked for: no fences to strip, no half-written objects.
//
// Photos can show people, number plates or addresses, so they only go to Gemini on the paid tier
// (billing is on for the project behind GOOGLE_AI_API_KEY, owner decision 2026-12-17), never to the
// free models elsewhere in the fallback chain.
export const GEMINI_VISION_MODEL = "gemini-flash-lite-latest";

// Gemini's schema format (an OpenAPI subset): types in capitals.
export type GeminiSchema =
  | { type: "STRING"; description?: string; enum?: string[]; format?: "enum"; nullable?: boolean }
  | { type: "BOOLEAN" | "NUMBER" | "INTEGER"; description?: string; nullable?: boolean }
  | { type: "ARRAY"; items: GeminiSchema; description?: string }
  | { type: "OBJECT"; properties: Record<string, GeminiSchema>; required?: string[]; propertyOrdering?: string[]; description?: string };

export type GeminiResult = { text: string; model: string } | { text: null; status: number; networkError: boolean };

export function isGeminiConfigured(): boolean {
  return !!process.env.GOOGLE_AI_API_KEY;
}

export async function geminiJson(opts: {
  prompt: string;
  images: { base64: string; mediaType: string }[];
  schema?: GeminiSchema;
  maxTokens: number;
  model?: string;
}): Promise<GeminiResult> {
  const key = process.env.GOOGLE_AI_API_KEY;
  if (!key) return { text: null, status: 0, networkError: false };
  const model = opts.model ?? GEMINI_VISION_MODEL;
  const body = {
    contents: [
      {
        role: "user",
        parts: [{ text: opts.prompt }, ...opts.images.map((img) => ({ inline_data: { mime_type: img.mediaType, data: img.base64 } }))],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      ...(opts.schema ? { responseSchema: opts.schema } : {}),
      maxOutputTokens: opts.maxTokens,
      temperature: 0.4,
    },
  };
  let res: Response | null = null;
  // One retry when Google is briefly busy (seen live: a 503 "overloaded" that passed a moment later).
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      res = null;
    }
    if (res && ![429, 500, 503].includes(res.status)) break;
    if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
  }
  if (!res) return { text: null, status: 0, networkError: true };
  if (!res.ok) {
    // Google's own explanation (e.g. a schema it doesn't accept), shortened; never contains the key.
    const why = await res.text().catch(() => "");
    console.error(`Gemini ${model} failed: ${res.status} ${why.replace(/\s+/g, " ").slice(0, 300)}`);
    return { text: null, status: res.status, networkError: false };
  }
  const json = await res.json().catch(() => null);
  const parts: { text?: string }[] = json?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((p) => p.text ?? "").join("").trim();
  if (!text) return { text: null, status: 200, networkError: false };
  return { text, model };
}
