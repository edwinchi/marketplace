// Browser speech voices per site language (components/listen-button.tsx). Dutch was missing, so
// the Dutch site read everything with an English voice.
export const SPEECH_LANG_BY_LOCALE: Record<string, string> = { en: "en-US", nl: "nl-NL", fr: "fr-FR", ar: "ar-SA", zh: "zh-CN" };

export function speechLang(locale: string): string {
  return SPEECH_LANG_BY_LOCALE[locale.slice(0, 2)] ?? "en-US";
}

// Markdown markers the ad description uses (## headers, - bullets, ** bold) read aloud as noise.
export function speakableText(markdown: string): string {
  return markdown
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\*\*|__|\+\+|\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
