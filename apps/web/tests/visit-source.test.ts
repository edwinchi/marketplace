import { describe, expect, it } from "vitest";
import { detectVisitSource, withSource } from "@/lib/visit-source";

const HOST = "marketitnow.net";

describe("detectVisitSource", () => {
  it("uses the link's own tag first", () => {
    expect(detectVisitSource("?utm_source=WhatsApp&utm_campaign=Burkina Launch", "", HOST)).toEqual({ source: "whatsapp", campaign: "burkina-launch" });
    expect(detectVisitSource("?src=email", "https://www.facebook.com/", HOST)).toEqual({ source: "email", campaign: "" });
  });
  it("recognises the referring site", () => {
    expect(detectVisitSource("", "https://l.facebook.com/l.php?u=x", HOST)?.source).toBe("facebook");
    expect(detectVisitSource("", "https://www.google.com/", HOST)?.source).toBe("google");
    expect(detectVisitSource("", "https://www.google.bf/", HOST)?.source).toBe("google");
    expect(detectVisitSource("", "https://mail.google.com/mail/u/0/", HOST)?.source).toBe("email");
    expect(detectVisitSource("", "https://t.co/abc", HOST)?.source).toBe("x");
    expect(detectVisitSource("", "https://lefaso.net/spip.php?article1", HOST)?.source).toBe("lefaso.net");
  });
  it("treats no referrer as direct, and our own pages as not a new arrival", () => {
    expect(detectVisitSource("", "", HOST)).toEqual({ source: "direct", campaign: "" });
    expect(detectVisitSource("", "https://marketitnow.net/about", HOST)).toBeNull();
    expect(detectVisitSource("", "https://www.marketitnow.net/", HOST)).toBeNull();
  });
});

describe("withSource", () => {
  it("adds the tag and keeps the rest of the link", () => {
    expect(withSource("https://marketitnow.net/about", "whatsapp")).toBe("https://marketitnow.net/about?utm_source=whatsapp");
    expect(withSource("https://marketitnow.net/listings/x?a=1", "facebook")).toBe("https://marketitnow.net/listings/x?a=1&utm_source=facebook");
  });
});
