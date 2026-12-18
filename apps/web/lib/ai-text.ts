// Shared text-only caller for the Seller Pro AI features (description polish, price
// suggestion write-up, translation) -- the same free-first, paid-fallback-last strategy
// analyze-photo-action.ts already uses for photo analysis, pulled out here so four separate
// features don't each reimplement the same fetch/retry loop.
//
// Attempts Groq, Gemini, and GitHub Models first (see lib/ai-providers.ts) -- each has its own,
// separate free daily quota, so they absorb the bulk of traffic and leave OpenRouter's much
// scarcer free quota as a backup-of-backups. Every one of them is entirely optional: with no
// GROQ_API_KEY/GOOGLE_AI_API_KEY/GITHUB_MODELS_TOKEN set, this falls straight through to the
// OpenRouter chain with no behavior change.
//
// "openrouter/free" leads the OpenRouter free-model portion of the list rather than a specific
// named free model -- confirmed live that a hardcoded free model slug (minimax/minimax-m3:free,
// formerly first here) can be deprecated by OpenRouter without notice (started returning 404
// "unavailable for free"), which broke every AI feature using this list until caught.
// openrouter/free is OpenRouter's own router to whatever free model is actually up right now, so
// it self-maintains against exactly that failure mode. The named models after it widen the free
// pool further -- each one that's rate-limited or down just costs one more attempt before the next.
//
// OPENAI_API_KEY (direct api.openai.com, paid, no free tier at all) is tried after every free
// option including OpenRouter's free models, but before OpenRouter's own paid
// anthropic/claude-sonnet-4.5 fallback -- gpt-4o-mini is far cheaper per call, so it's the
// cost-minimizing choice for "first paid attempt" once every free option has failed.
import { buildProviderAttempts } from "./ai-providers";

// Free list refreshed 2026-12-14 against OpenRouter's live model list (api/v1/models) and a real
// request each: nex-agi/nex-n2.5-pro, liquid/lfm-2.5-2.6b and nvidia/nemotron-3-super-120b-a12b no
// longer exist (each one spent a request of the free daily quota for nothing). Answered correctly:
// openrouter/free, nvidia/nemotron-3-ultra-550b-a55b and nvidia/nemotron-3.5-super-vl (text and
// photos). gemma-4 and z-ai/glm-5.3 exist but were busy (429) at the time; kept as extra free tries.
// Dropped after testing: answers came back empty (reasoning ate the budget): meta/muse-ember-1.1,
// nvidia/nemotron-3.5-lightning, recursive/flint-v1.1, nemotron-3-nano-omni-reasoning.
const OPENROUTER_FREE_MODELS = [
  "openrouter/free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-31b-it:free",
  "z-ai/glm-5.3:free",
];
const OPENROUTER_PAID_MODEL = "anthropic/claude-sonnet-4.5";

export async function callFreeTextModel(prompt: string, maxTokens = 800): Promise<{ text: string | null; error: string | null }> {
  // OPENROUTER_MODEL forces one specific OpenRouter model for testing -- skips OpenAI/the paid
  // OpenRouter fallback entirely so the override is exact, not "this model, then paid options too."
  const openRouterModels = process.env.OPENROUTER_MODEL ? [process.env.OPENROUTER_MODEL] : OPENROUTER_FREE_MODELS;
  const openRouterPaidModel = process.env.OPENROUTER_MODEL ? null : OPENROUTER_PAID_MODEL;
  const attempts = buildProviderAttempts(openRouterModels, openRouterPaidModel, false);
  if (attempts.length === 0) return { text: null, error: "AI isn't set up on this server yet." };

  let res: Response | null = null;
  let lastStatus = 0;
  let networkError = false;
  let emptyAnswer = false;
  for (const attempt of attempts) {
    // reasoning:{exclude:true} is an OpenRouter-specific extension -- some free models there default
    // to burning the whole token budget on internal "thinking" before ever emitting real content.
    // Groq/Gemini's OpenAI-compatible endpoints don't recognize this field, so only send it to OpenRouter.
    const body: Record<string, unknown> = { model: attempt.model, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] };
    if (attempt.baseUrl.includes("openrouter.ai")) body.reasoning = { exclude: true };
    try {
      res = await fetch(attempt.baseUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${attempt.apiKey}`,
          ...attempt.extraHeaders,
        },
        body: JSON.stringify(body),
      });
      networkError = false;
    } catch {
      res = null;
      networkError = true;
      continue;
    }
    if (res.ok) {
      // A free model sometimes answers 200 with no text at all (its "thinking" used the whole
      // budget): try the next model instead of giving up (found 2026-12-18 translating an ad).
      const text = contentText(await res.json().catch(() => null));
      if (text) return { text, error: null };
      emptyAnswer = true;
      continue;
    }
    lastStatus = res.status;
  }

  if (emptyAnswer) return { text: null, error: "Couldn't make sense of that — try again." };
  if (!res || !res.ok) {
    if (!res && networkError) return { text: null, error: "Couldn't reach the AI service. Check your connection and try again." };
    if (lastStatus === 429) return { text: null, error: "AI is busy right now — try again in a moment." };
    if (lastStatus === 402) return { text: null, error: "AI is temporarily unavailable — the account behind it needs more credits." };
    return { text: null, error: `AI request failed (${lastStatus}). Try again in a moment.` };
  }

  return { text: null, error: "Couldn't make sense of that — try again." };
}

// The answer text of an OpenAI-compatible chat response (a string, or a list of text parts).
function contentText(json: unknown): string {
  const content = (json as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((p: { text?: string }) => p?.text ?? "").join("") : "";
  return text.trim();
}

export function parseJsonResponse<T>(text: string): T | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}
