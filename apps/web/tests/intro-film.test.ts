import { describe, expect, it } from "vitest";
import { introFilmFor } from "@/lib/intro-film";

describe("introFilmFor", () => {
  it("gives French, Dutch and Arabic visitors their own film", () => {
    expect(introFilmFor("fr").src).toBe("/about/intro-fr.mp4");
    expect(introFilmFor("nl").poster).toBe("/about/intro-poster-nl.jpg");
    expect(introFilmFor("ar").downloadName).toBe("MarketitNow-ar.mp4");
  });
  it("falls back to the English film", () => {
    expect(introFilmFor("en").src).toBe("/about/intro.mp4");
    expect(introFilmFor("zh").src).toBe("/about/intro.mp4");
  });
});
