// Bus trips page (/travel, owner 2026-12-20). Travellers pick a bus company from the partner list
// and send it a booking request on WhatsApp, pre-filled in the format the companies already use
// (Musango's auto-reply asks for exactly these 7 details). MarketitNow passes the request on and
// counts it (travel_requests, no names or phone numbers); seats, prices and payment are arranged
// with the company itself.

export type TravelAgency = { id: string; name: string; cities: string[]; language: "en" | "fr"; whatsapp: string };

export type BookingInput = {
  from: string;
  to: string;
  date: string; // YYYY-MM-DD
  passengers: number;
  time: string; // free text: "morning", "08:00"...
  name: string;
  phone: string;
  service: "vip" | "classic";
};

export type ParcelInput = { from: string; to: string; item: string; name: string; phone: string };

const clip = (s: unknown, max: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Checks a booking form; returns the cleaned input or the name of the first bad field.
export function parseBooking(raw: Record<string, unknown>, today = new Date()): { ok: true; value: BookingInput } | { ok: false; field: keyof BookingInput } {
  const from = clip(raw.from, 60), to = clip(raw.to, 60), date = clip(raw.date, 10), time = clip(raw.time, 40);
  const name = clip(raw.name, 80), phone = clip(raw.phone, 30), passengers = Number(raw.passengers);
  const service = raw.service === "vip" ? "vip" : raw.service === "classic" ? "classic" : null;
  if (!from) return { ok: false, field: "from" };
  if (!to || to.toLowerCase() === from.toLowerCase()) return { ok: false, field: "to" };
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00Z`) : null;
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (!d || Number.isNaN(d.getTime()) || d.getTime() < start.getTime() || d.getTime() > start.getTime() + 366 * 864e5) return { ok: false, field: "date" };
  if (!Number.isInteger(passengers) || passengers < 1 || passengers > 60) return { ok: false, field: "passengers" };
  if (!name) return { ok: false, field: "name" };
  if (phone.replace(/\D/g, "").length < 8) return { ok: false, field: "phone" };
  if (!service) return { ok: false, field: "service" };
  return { ok: true, value: { from, to, date, passengers, time, name, phone, service } };
}

export function parseParcel(raw: Record<string, unknown>): { ok: true; value: ParcelInput } | { ok: false; field: keyof ParcelInput } {
  const from = clip(raw.from, 60), to = clip(raw.to, 60), item = clip(raw.item, 160), name = clip(raw.name, 80), phone = clip(raw.phone, 30);
  if (!from) return { ok: false, field: "from" };
  if (!to || to.toLowerCase() === from.toLowerCase()) return { ok: false, field: "to" };
  if (!item) return { ok: false, field: "item" };
  if (!name) return { ok: false, field: "name" };
  if (phone.replace(/\D/g, "").length < 8) return { ok: false, field: "phone" };
  return { ok: true, value: { from, to, item, name, phone } };
}

function longDate(iso: string, lang: "en" | "fr"): string {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
}

// The WhatsApp message, in the company's own language, in the order its booking reply asks for.
export function bookingMessage(agency: Pick<TravelAgency, "name" | "language">, b: BookingInput): string {
  const fr = agency.language === "fr";
  const lines = fr
    ? [
        `Bonjour ${agency.name}, je souhaite réserver un voyage (via MarketitNow.net) :`,
        `1️⃣ Départ : ${b.from}`,
        `2️⃣ Destination : ${b.to}`,
        `3️⃣ Date : ${longDate(b.date, "fr")}`,
        `4️⃣ Passagers : ${b.passengers}`,
        `5️⃣ Heure de départ souhaitée : ${b.time || "indifférent"}`,
        `6️⃣ Nom et téléphone : ${b.name}, ${b.phone}`,
        `7️⃣ Service : ${b.service === "vip" ? "VIP" : "Classique"}`,
        `Merci de me confirmer la disponibilité et le prix.`,
      ]
    : [
        `Hello ${agency.name}, I would like to book a trip (via MarketitNow.net):`,
        `1️⃣ Departure: ${b.from}`,
        `2️⃣ Destination: ${b.to}`,
        `3️⃣ Travel date: ${longDate(b.date, "en")}`,
        `4️⃣ Passengers: ${b.passengers}`,
        `5️⃣ Preferred departure time: ${b.time || "any"}`,
        `6️⃣ Name and phone: ${b.name}, ${b.phone}`,
        `7️⃣ Service: ${b.service === "vip" ? "VIP" : "Classic"}`,
        `Please confirm availability and the price.`,
      ];
  return lines.join("\n");
}

export function parcelMessage(agency: Pick<TravelAgency, "name" | "language">, p: ParcelInput): string {
  return agency.language === "fr"
    ? [`Bonjour ${agency.name}, je souhaite envoyer un colis (via MarketitNow.net) :`, `- De : ${p.from}`, `- À : ${p.to}`, `- Contenu : ${p.item}`, `- Nom et téléphone : ${p.name}, ${p.phone}`, `Quel est le prix et où dois-je le déposer ?`].join("\n")
    : [`Hello ${agency.name}, I would like to send a parcel (via MarketitNow.net):`, `- From: ${p.from}`, `- To: ${p.to}`, `- Contents: ${p.item}`, `- Name and phone: ${p.name}, ${p.phone}`, `What is the price and where should I drop it off?`].join("\n");
}

// Same as lib/partner-outreach.ts's whatsappUrl, kept here so this file has no server-only imports.
export function waLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

export function bookingUrl(agency: TravelAgency, b: BookingInput): string {
  return waLink(agency.whatsapp, bookingMessage(agency, b));
}
export function parcelUrl(agency: TravelAgency, p: ParcelInput): string {
  return waLink(agency.whatsapp, parcelMessage(agency, p));
}

// Every city any listed company serves, sorted, for the From / To menus.
export function allCities(agencies: Pick<TravelAgency, "cities">[], locale = "en"): string[] {
  const seen = new Map<string, string>();
  for (const a of agencies) for (const c of a.cities) if (c.trim()) seen.set(c.trim().toLowerCase(), c.trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b, locale));
}

// Companies serving both cities (either one alone when only one is chosen).
export function agenciesFor<T extends Pick<TravelAgency, "cities">>(agencies: T[], from?: string | null, to?: string | null): T[] {
  const has = (a: T, c: string) => a.cities.some((x) => x.toLowerCase() === c.toLowerCase());
  return agencies.filter((a) => (!from || has(a, from)) && (!to || has(a, to)));
}
