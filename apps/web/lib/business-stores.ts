// Business store addresses (supabase/migrations/20260101010600): shared by the My account form,
// its server actions and the "Store address" block on ads.

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type DayHours = { open: string; close: string } | null;
export type OpeningHours = Partial<Record<Weekday, DayHours>>;

export type BusinessStore = {
  id: string;
  region: string | null;
  city: string;
  address: string;
  directions: string | null;
  opening_hours: OpeningHours;
  timezone: string;
  photo_keys: string[];
  // From 20260101010700 (read best-effort with storeExtras below).
  name?: string | null;
  maps_url?: string | null;
  has_registration_doc?: boolean;
};

// Google Maps share links only (maps.app.goo.gl, goo.gl/maps, google.<tld>/maps): anything else
// is dropped, so a store can't link buyers to an arbitrary site from the ad page.
export function safeMapsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase();
    const ok =
      host === "maps.app.goo.gl" ||
      (host === "goo.gl" && u.pathname.startsWith("/maps")) ||
      (/^(www\.)?google\.[a-z.]{2,6}$/.test(host) && u.pathname.startsWith("/maps")) ||
      /^maps\.google\.[a-z.]{2,6}$/.test(host);
    return ok ? u.toString() : null;
  } catch {
    return null;
  }
}

export const MAX_STORES = 3;
export const MAX_STORE_PHOTOS = 4;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export function isTime(value: unknown): value is string {
  return typeof value === "string" && TIME.test(value);
}

// Only well-formed days survive (anything else counts as closed).
export function normalizeHours(raw: unknown): OpeningHours {
  const out: OpeningHours = {};
  if (!raw || typeof raw !== "object") return out;
  for (const day of WEEKDAYS) {
    const v = (raw as Record<string, unknown>)[day] as { open?: unknown; close?: unknown } | null | undefined;
    out[day] = v && isTime(v.open) && isTime(v.close) && v.open < v.close ? { open: v.open, close: v.close } : null;
  }
  return out;
}

function zonedParts(now: Date, timezone: string): { day: Weekday; time: string } {
  let tz = timezone;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "UTC";
  }
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: get("weekday").toLowerCase().slice(0, 3) as Weekday, time: `${get("hour")}:${get("minute")}` };
}

// Whether the store is open at `now`, in the store's own time zone.
export function isOpenNow(hours: OpeningHours, timezone: string, now: Date): boolean {
  const { day, time } = zonedParts(now, timezone);
  const today = hours[day];
  return !!today && time >= today.open && time < today.close;
}

// "Mon – Fri, 09:00–18:00 · Sat, 10:00–14:00": consecutive days with the same hours grouped, in
// the visitor's language. Empty when no day has hours.
export function summarizeHours(hours: OpeningHours, locale: string): string {
  // 2026-12-14 is a Monday: index 0..6 -> Mon..Sun, for localized short weekday names.
  const dayName = (i: number) => new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 11, 14 + i)));
  const groups: { from: number; to: number; hours: NonNullable<DayHours> }[] = [];
  WEEKDAYS.forEach((day, i) => {
    const h = hours[day];
    if (!h) return;
    const last = groups[groups.length - 1];
    if (last && last.to === i - 1 && last.hours.open === h.open && last.hours.close === h.close) last.to = i;
    else groups.push({ from: i, to: i, hours: h });
  });
  return groups
    .map((g) => `${g.from === g.to ? dayName(g.from) : `${dayName(g.from)} – ${dayName(g.to)}`}, ${g.hours.open}–${g.hours.close}`)
    .join(" · ");
}
