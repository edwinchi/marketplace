import { describe, expect, it } from "vitest";
import { keepsOriginalTitle, partnerBuyUrl, cleanBuyUrl, isPartnerSeller } from "@/lib/partner-sellers";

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

describe("cleanBuyUrl", () => {
  it("keeps full https links and refuses the rest", () => {
    expect(cleanBuyUrl(" https://cameroonbooks.com/product/x/ ")).toBe("https://cameroonbooks.com/product/x/");
    expect(cleanBuyUrl("http://cameroonbooks.com/")).toBeNull();
    expect(cleanBuyUrl("javascript:alert(1)")).toBeNull();
    expect(cleanBuyUrl("https://localhost/")).toBeNull();
    expect(cleanBuyUrl("")).toBeNull();
    expect(cleanBuyUrl(42)).toBeNull();
  });
});

describe("isPartnerSeller", () => {
  it("is true only for partner accounts", () => {
    expect(isPartnerSeller("marketitnow-books")).toBe(true);
    expect(isPartnerSeller("someone")).toBe(false);
    expect(isPartnerSeller(null)).toBe(false);
  });
});
