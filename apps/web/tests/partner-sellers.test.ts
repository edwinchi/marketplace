import { describe, expect, it } from "vitest";
import { keepsOriginalTitle, partnerBuyUrl } from "@/lib/partner-sellers";

describe("partnerBuyUrl", () => {
  it("returns the https buy link of a partner seller's ad", () => {
    expect(partnerBuyUrl("marketitnow-books", { buy_url: "https://shop.example.com/book?id=1" })).toBe("https://shop.example.com/book?id=1");
  });
  it("ignores a link on anyone else's ad", () => {
    expect(partnerBuyUrl("someone", { buy_url: "https://shop.example.com/" })).toBeNull();
    expect(partnerBuyUrl(null, { buy_url: "https://shop.example.com/" })).toBeNull();
  });
  it("ignores non-https, broken or missing links", () => {
    expect(partnerBuyUrl("marketitnow-books", { buy_url: "http://shop.example.com/" })).toBeNull();
    expect(partnerBuyUrl("marketitnow-books", { buy_url: "javascript:alert(1)" })).toBeNull();
    expect(partnerBuyUrl("marketitnow-books", { buy_url: "not a url" })).toBeNull();
    expect(partnerBuyUrl("marketitnow-books", {})).toBeNull();
    expect(partnerBuyUrl("marketitnow-books", null)).toBeNull();
  });
});

describe("keepsOriginalTitle", () => {
  it("keeps the posted title only on partner sellers' ads", () => {
    expect(keepsOriginalTitle("marketitnow-books")).toBe(true);
    expect(keepsOriginalTitle("someone")).toBe(false);
    expect(keepsOriginalTitle(null)).toBe(false);
  });
});
