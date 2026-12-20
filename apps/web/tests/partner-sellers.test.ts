import { describe, expect, it } from "vitest";
import { keepsOriginalTitle, listingBuyUrl, cleanBuyUrl } from "@/lib/partner-sellers";

describe("listingBuyUrl", () => {
  it("returns the https buy link of any seller's ad", () => {
    expect(listingBuyUrl({ buy_url: "https://shop.example.com/book?id=1" })).toBe("https://shop.example.com/book?id=1");
  });
  it("ignores non-https, broken or missing links", () => {
    expect(listingBuyUrl({ buy_url: "http://shop.example.com/" })).toBeNull();
    expect(listingBuyUrl({ buy_url: "javascript:alert(1)" })).toBeNull();
    expect(listingBuyUrl({ buy_url: "not a url" })).toBeNull();
    expect(listingBuyUrl({})).toBeNull();
    expect(listingBuyUrl(null)).toBeNull();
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
