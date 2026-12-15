import { describe, expect, it } from "vitest";
import { isOpenNow, normalizeHours, summarizeHours } from "@/lib/business-stores";

const weekdays = { open: "09:00", close: "18:00" };
const hours = normalizeHours({ mon: weekdays, tue: weekdays, wed: weekdays, thu: weekdays, fri: weekdays, sat: { open: "10:00", close: "14:00" }, sun: null });

describe("normalizeHours", () => {
  it("keeps valid days and closes anything malformed", () => {
    const h = normalizeHours({ mon: { open: "09:00", close: "18:00" }, tue: { open: "18:00", close: "09:00" }, wed: { open: "9am", close: "5pm" } });
    expect(h.mon).toEqual({ open: "09:00", close: "18:00" });
    expect(h.tue).toBeNull();
    expect(h.wed).toBeNull();
    expect(h.sun).toBeNull();
  });
});

describe("isOpenNow", () => {
  it("uses the store's own time zone", () => {
    // Monday 2026-12-14 08:30 UTC = 09:30 in Lagos (UTC+1): open there, still closed in UTC.
    const now = new Date("2026-12-14T08:30:00Z");
    expect(isOpenNow(hours, "Africa/Lagos", now)).toBe(true);
    expect(isOpenNow(hours, "UTC", now)).toBe(false);
  });
  it("is closed on a closed day and treats an unknown zone as UTC", () => {
    expect(isOpenNow(hours, "Africa/Lagos", new Date("2026-12-20T12:00:00Z"))).toBe(false); // Sunday
    expect(isOpenNow(hours, "Not/AZone", new Date("2026-12-14T12:00:00Z"))).toBe(true);
  });
});

describe("summarizeHours", () => {
  it("groups consecutive days with the same hours", () => {
    expect(summarizeHours(hours, "en")).toBe("Mon – Fri, 09:00–18:00 · Sat, 10:00–14:00");
  });
  it("is empty when the store has no hours", () => {
    expect(summarizeHours({}, "en")).toBe("");
  });
});
