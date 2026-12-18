import { describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/ai-text", () => ({ callFreeTextModel: vi.fn(), parseJsonResponse: vi.fn() }));
import { buildAutoTranslatePrompt, translationRowsFromParsed, SITE_LANGUAGES } from "@/lib/listing-auto-translate";

describe("automatic listing translation", () => {
  it("asks for the source language and every site language in one call", () => {
    const prompt = buildAutoTranslatePrompt("Vélo de ville", "Bon état");
    expect(prompt).toContain('"source"');
    for (const l of SITE_LANGUAGES) expect(prompt).toContain(`"${l}"`);
    expect(prompt).toContain("Vélo de ville");
  });
  it("keeps only the target languages, never the source", () => {
    const parsed = { en: { title: "City bike", description: "Good condition" }, fr: { title: "Vélo de ville", description: "Bon état" } };
    const rows = translationRowsFromParsed(parsed, SITE_LANGUAGES.filter((l) => l !== "fr"), "id-1");
    expect(rows.map((r) => r.language_code)).toEqual(["en"]);
  });
});
