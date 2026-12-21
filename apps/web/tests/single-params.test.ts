import { describe, expect, it } from "vitest";
import { singleParams } from "@/lib/browse";

describe("singleParams", () => {
  it("keeps the first of repeated values", () => {
    expect(singleParams<Record<string, string>>({ page: ["1", "2"], sort: "newest" })).toEqual({ page: "1", sort: "newest" });
  });
  it("caps each value's length", () => {
    expect(singleParams<Record<string, string>>({ city: "a".repeat(500) }, 200).city).toHaveLength(200);
  });
  it("drops empty arrays and undefined values", () => {
    expect(singleParams<Record<string, string>>({ a: [], b: undefined })).toEqual({});
  });
});
