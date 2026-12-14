import { describe, expect, it } from "vitest";
import { CHINESE_PREFERRED_MODELS, preferModels, type ProviderAttempt } from "@/lib/ai-providers";

const a = (model: string): ProviderAttempt => ({ baseUrl: "https://example.test", apiKey: "k", model });

describe("preferModels (Chinese photo analysis)", () => {
  it("moves the preferred models to the front, in order, and keeps the rest as backups", () => {
    const attempts = [a("gemini-flash-lite-latest"), a("openrouter/free"), a("google/gemma-4-26b-a4b-it:free"), a("google/gemma-4-31b-it:free"), a("paid")];
    expect(preferModels(attempts, CHINESE_PREFERRED_MODELS).map((x) => x.model)).toEqual([
      "google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free", "gemini-flash-lite-latest", "openrouter/free", "paid",
    ]);
  });
  it("changes nothing when the preferred models aren't available", () => {
    const attempts = [a("gemini-flash-lite-latest"), a("paid")];
    expect(preferModels(attempts, CHINESE_PREFERRED_MODELS)).toEqual(attempts);
  });
});
