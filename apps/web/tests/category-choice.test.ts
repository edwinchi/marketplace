import { describe, expect, it } from "vitest";
import { buildCategoryPickPrompt, buildItemPrompt, keywordMatchesName, mergeShortlists, parseCategoryChoice, parseCountryReply, parseItemReply, titleKeywords } from "@/lib/category-choice";
import { aiWritingLanguage } from "@/lib/ai-photo-analysis";

describe("parseCategoryChoice", () => {
  it("reads the 1-based choice as a 0-based index", () => {
    expect(parseCategoryChoice('{"choice": 3}', 5)).toBe(2);
    expect(parseCategoryChoice('<think>hmm</think>\n```json\n{"choice": "1"}\n```', 5)).toBe(0);
  });
  it("rejects numbers outside the list and replies without a choice", () => {
    expect(parseCategoryChoice('{"choice": 0}', 5)).toBeNull();
    expect(parseCategoryChoice('{"choice": 6}', 5)).toBeNull();
    expect(parseCategoryChoice("Books › Fiction", 5)).toBeNull();
    expect(parseCategoryChoice(null, 5)).toBeNull();
  });
});

describe("parseItemReply", () => {
  it("extracts the item phrase", () => {
    expect(parseItemReply('{"item": "paperback novel"}')).toBe("paperback novel");
    expect(parseItemReply('{"item": ""}')).toBeNull();
    expect(parseItemReply(null)).toBeNull();
  });
});

describe("mergeShortlists", () => {
  it("keeps first-seen order, drops repeats, caps the length", () => {
    expect(mergeShortlists([["a", "b"], ["b", "c", "d"]], 3)).toEqual(["a", "b", "c"]);
  });
});

describe("buildCategoryPickPrompt", () => {
  it("numbers the candidates from 1", () => {
    const prompt = buildCategoryPickPrompt({ title: "Roman", item: "novel" }, ["Books › Fiction", "Stamps & Coins › Netherlands"]);
    expect(prompt).toContain("1. Books › Fiction\n2. Stamps & Coins › Netherlands");
    expect(prompt).toContain("Item: novel");
  });
});

describe("keyword fallback", () => {
  it("matches whole words, not letters hidden inside another word", () => {
    // The live bug: "het" (Dutch "the") matched "Sugar Sachets".
    expect(keywordMatchesName("het", "Sugar Sachets")).toBe(false);
    expect(keywordMatchesName("shirt", "T-shirts")).toBe(true);
    expect(keywordMatchesName("fiets", "Damesfietsen")).toBe(false);
    expect(keywordMatchesName("dames", "Damesfietsen")).toBe(true);
  });
  it("splits titles on punctuation and keeps accented letters", () => {
    expect(titleKeywords("Livre de cuisine – édition 2020, très bon")).toEqual(["livre", "cuisine", "édition", "2020", "très", "bon"]);
  });
});

describe("place-bound listings (holiday homes)", () => {
  it("asks the model for the country and reads it back", () => {
    expect(buildItemPrompt("Appartement de vacances à Dakar")).toContain('"country"');
    expect(parseCountryReply('{"item": "holiday apartment", "country": "Senegal"}')).toBe("Senegal");
    expect(parseCountryReply('{"item": "novel", "country": ""}')).toBeNull();
    expect(parseCountryReply(null)).toBeNull();
  });
  it("tells the picker that a holiday home's own country category is the most specific", () => {
    const prompt = buildCategoryPickPrompt({ title: "Vakantiehuis in Kenia", item: "holiday home", country: "Kenya" }, ["Houses & Rooms › Holiday property", "Holidays › Africa › Kenya"]);
    expect(prompt).toContain("Location: Kenya");
    expect(prompt).toMatch(/holiday home.*own country or region/);
  });
});

describe("aiWritingLanguage", () => {
  it("writes in the seller's site language, English for anything unknown", () => {
    expect(aiWritingLanguage("nl")).toBe("Dutch");
    expect(aiWritingLanguage("fr")).toBe("French");
    expect(aiWritingLanguage("ar")).toBe("Arabic");
    expect(aiWritingLanguage("zh")).toBe("Simplified Chinese");
    expect(aiWritingLanguage("de")).toBe("English");
    expect(aiWritingLanguage(undefined)).toBe("English");
  });
});
