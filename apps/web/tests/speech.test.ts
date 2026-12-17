import { describe, expect, it } from "vitest";
import { speakableText, speechLang } from "@/lib/speech";

describe("speech", () => {
  it("has a Dutch voice", () => {
    expect(speechLang("nl")).toBe("nl-NL");
    expect(speechLang("ar")).toBe("ar-SA");
  });
  it("drops markdown markers", () => {
    expect(speakableText("## Mooie fiets\nLicht.\n- Zeven versnellingen\n**Nieuw**")).toBe("Mooie fiets Licht. Zeven versnellingen Nieuw");
  });
});
