import { describe, expect, it } from "vitest";
import { agenciesFor, allCities, bookingMessage, bookingUrl, parcelMessage, parseBooking, parseParcel } from "@/lib/travel";

const today = new Date("2026-12-20T09:00:00Z");
const good = { from: "Buea", to: "Douala", date: "2026-12-24", passengers: "2", time: "morning", name: "Ama", phone: "+237 6 70 00 00 00", service: "vip" };
const musango = { id: "m", name: "Musango Bus Service", cities: ["Buea", "Limbe", "Douala"], language: "en" as const, whatsapp: "237673000800" };
const buca = { id: "b", name: "Buca Voyages", cities: ["Yaoundé", "Douala"], language: "fr" as const, whatsapp: "237695478893" };

describe("booking form", () => {
  it("accepts a complete trip", () => {
    const r = parseBooking(good, today);
    expect(r.ok && r.value).toMatchObject({ from: "Buea", to: "Douala", passengers: 2, service: "vip" });
  });
  it("names the first field that's wrong", () => {
    expect(parseBooking({ ...good, from: "" }, today)).toEqual({ ok: false, field: "from" });
    expect(parseBooking({ ...good, to: "buea" }, today)).toEqual({ ok: false, field: "to" });
    expect(parseBooking({ ...good, date: "2026-12-19" }, today)).toEqual({ ok: false, field: "date" });
    expect(parseBooking({ ...good, date: "2028-01-01" }, today)).toEqual({ ok: false, field: "date" });
    expect(parseBooking({ ...good, passengers: "0" }, today)).toEqual({ ok: false, field: "passengers" });
    expect(parseBooking({ ...good, passengers: "2.5" }, today)).toEqual({ ok: false, field: "passengers" });
    expect(parseBooking({ ...good, name: " " }, today)).toEqual({ ok: false, field: "name" });
    expect(parseBooking({ ...good, phone: "123" }, today)).toEqual({ ok: false, field: "phone" });
    expect(parseBooking({ ...good, service: "first" }, today)).toEqual({ ok: false, field: "service" });
  });
  it("allows today", () => {
    expect(parseBooking({ ...good, date: "2026-12-20" }, today).ok).toBe(true);
  });
});

describe("WhatsApp message", () => {
  it("follows the company's 7 booking questions, in English for an English company", () => {
    const r = parseBooking(good, today);
    if (!r.ok) throw new Error("bad");
    const m = bookingMessage(musango, r.value);
    expect(m).toContain("Hello Musango Bus Service");
    expect(m).toContain("1️⃣ Departure: Buea");
    expect(m).toContain("3️⃣ Travel date: Thursday, 24 December 2026");
    expect(m).toContain("6️⃣ Name and phone: Ama, +237 6 70 00 00 00");
    expect(m).toContain("7️⃣ Service: VIP");
    expect(bookingUrl(musango, r.value)).toMatch(/^https:\/\/wa\.me\/237673000800\?text=Hello%20Musango/);
  });
  it("is in French for a French company", () => {
    const r = parseBooking({ ...good, from: "Yaoundé", service: "classic", time: "" }, today);
    if (!r.ok) throw new Error("bad");
    const m = bookingMessage(buca, r.value);
    expect(m).toContain("Bonjour Buca Voyages");
    expect(m).toContain("3️⃣ Date : jeudi 24 décembre 2026");
    expect(m).toContain("5️⃣ Heure de départ souhaitée : indifférent");
    expect(m).toContain("7️⃣ Service : Classique");
  });
  it("covers parcels too", () => {
    const p = parseParcel({ from: "Buea", to: "Douala", item: "a box of books", name: "Ama", phone: "670000000" });
    if (!p.ok) throw new Error("bad");
    expect(parcelMessage(buca, p.value)).toContain("je souhaite envoyer un colis");
    expect(parseParcel({ from: "Buea", to: "Douala", item: "", name: "A", phone: "670000000" })).toEqual({ ok: false, field: "item" });
  });
});

describe("routes", () => {
  it("lists every city once and filters companies by route", () => {
    expect(allCities([musango, buca])).toEqual(["Buea", "Douala", "Limbe", "Yaoundé"]);
    expect(agenciesFor([musango, buca], "Douala", null).map((a) => a.id)).toEqual(["m", "b"]);
    expect(agenciesFor([musango, buca], "Buea", "Douala").map((a) => a.id)).toEqual(["m"]);
    expect(agenciesFor([musango, buca], "Limbe", "Yaoundé")).toEqual([]);
  });
});
