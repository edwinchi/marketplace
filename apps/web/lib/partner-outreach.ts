import crypto from "node:crypto";

// Outreach & partner CRM (owner, 2026-12-20): invite businesses (couriers, bus companies, ...) to
// list their services on MarketitNow. Semi-automatic on purpose: an email goes out only when the
// admin clicks Send (Resend), and WhatsApp is a pre-filled wa.me link the admin opens and sends
// by hand -- no WhatsApp automation, which gets numbers banned.
//
// Rules (EU/Dutch B2B outreach and the owner's own): only an organisation's own published address,
// one email per lead unless the admin sends again, at most OUTREACH_DAILY_LIMIT a day, every email
// carries who we are and a working opt-out link, and an opted-out lead never gets anything again.

export const OUTREACH_DAILY_LIMIT = 20;

// Start of the rolling 24 hours the daily limit counts (ISO time).
export function dailyWindowStart(now = Date.now()): string {
  return new Date(now - 24 * 3600 * 1000).toISOString();
}
export const LEAD_STATUSES = ["new", "emailed", "whatsapp_sent", "replied", "onboarded", "opted_out"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type LeadLanguage = "en" | "fr";

const SITE = "https://marketitnow.net";

// WhatsApp wants the full international number as digits only ("237673000800"). Accepts what
// people paste: "+237 6 73 00 08 00", "00237…", dashes, brackets.
export function normalizeWhatsapp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[^0-9+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  digits = digits.replace(/\D/g, "");
  return /^[1-9][0-9]{7,14}$/.test(digits) ? digits : null;
}

export function whatsappUrl(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function normalizeEmail(raw: string | null | undefined): string | null {
  const e = raw?.trim().toLowerCase();
  return e && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 254 ? e : null;
}

// Opt-out links are signed, so nobody can opt out someone else by guessing ids.
function optOutKey(): string {
  return process.env.OUTREACH_OPTOUT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}
type LinkPurpose = "opt-out" | "preview";
function signLead(purpose: LinkPurpose, leadId: string, key: string): string {
  return crypto.createHmac("sha256", `partner-${purpose}:${key}`).update(leadId).digest("hex").slice(0, 32);
}
function validSignature(purpose: LinkPurpose, leadId: string, token: string | null | undefined, key: string): boolean {
  if (!key || !token || !/^[0-9a-f]{32}$/.test(token)) return false;
  const a = Buffer.from(signLead(purpose, leadId, key));
  const b = Buffer.from(token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function optOutToken(leadId: string, key = optOutKey()): string {
  return signLead("opt-out", leadId, key);
}
export function validOptOutToken(leadId: string, token: string | null | undefined, key = optOutKey()): boolean {
  return validSignature("opt-out", leadId, token, key);
}
export function optOutUrl(leadId: string): string {
  return `${SITE}/partners/opt-out?id=${leadId}&t=${optOutToken(leadId)}`;
}

// The private preview of the page we'd publish for a lead (app/partners/preview). Signed like the
// opt-out link, and a different signature, so one can't be turned into the other.
export function previewToken(leadId: string, key = optOutKey()): string {
  return signLead("preview", leadId, key);
}
export function validPreviewToken(leadId: string, token: string | null | undefined, key = optOutKey()): boolean {
  return validSignature("preview", leadId, token, key);
}
export function previewUrl(leadId: string): string {
  return `${SITE}/partners/preview?id=${leadId}&t=${previewToken(leadId)}`;
}

// The ad we'd publish for a business, from the lead's own details. Plain and factual: no
// "official", nothing said on the business's behalf. Shown first as a private preview; published
// only after the business says yes (owner's choice, 2026-12-20).
export function buildListingDraft(lead: { name: string; language: string; cities: string[]; email: string | null; whatsapp_phone: string | null }): { title: string; description: string } {
  const fr = lead.language === "fr";
  const cities = lead.cities.length ? lead.cities.join(", ") : fr ? "Cameroun" : "Cameroon";
  const contact = [lead.whatsapp_phone ? `WhatsApp: +${lead.whatsapp_phone}` : null, lead.email ? `E-mail: ${lead.email}` : null].filter(Boolean).join("\n");
  const title = (fr ? `${lead.name} – Transport interurbain et envoi de colis` : `${lead.name} – Intercity transport and parcel delivery`).slice(0, 160);
  const description = fr
    ? `${lead.name} propose le transport de passagers et l'envoi de colis entre villes.\n\nVilles desservies : ${cities}.\n\n${contact ? `Contact :\n${contact}\n\n` : ""}Pour envoyer un colis ou réserver un trajet, contactez directement ${lead.name}.`
    : `${lead.name} offers passenger transport and parcel delivery between cities.\n\nCities served: ${cities}.\n\n${contact ? `Contact:\n${contact}\n\n` : ""}To send a parcel or book a trip, contact ${lead.name} directly.`;
  return { title, description };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export type Pitch = { subject: string; text: string; html: string; whatsapp: string };

// The pitch, in the lead's language. `companyLine` (OUTREACH_COMPANY_LINE, e.g. the registered
// name and KVK number) is added to the footer when set.
export function buildPitch(name: string, lang: LeadLanguage, optOut: string, companyLine?: string | null, preview?: string | null): Pitch {
  const post = `${SITE}/listings/new`;
  const fr = lang === "fr";
  const paragraphs = fr
    ? [
        `Bonjour l'équipe ${name},`,
        `Je vous contacte au nom de MarketitNow (${SITE}), une plateforme d'annonces gratuite où l'on achète et vend au Cameroun et ailleurs en Afrique.`,
        `Beaucoup de nos vendeurs et acheteurs sont dans des villes différentes et ont besoin d'agences fiables comme ${name} pour envoyer leurs colis.`,
        preview
          ? `Nous avons préparé une page gratuite pour ${name}. Elle n'est pas publiée : voyez à quoi elle ressemblerait, et si elle vous convient, cliquez sur « Oui, publier ma page » : ${preview}`
          : `Nous vous invitons à publier gratuitement vos services de transport et de colis dans notre catégorie Services : ${post}`,
        `Si vous souhaitez en discuter, répondez simplement à cet e-mail.`,
        `Cordialement,\nL'équipe MarketitNow`,
      ]
    : [
        `Hello ${name} team,`,
        `I'm writing from MarketitNow (${SITE}), a free online marketplace where people buy and sell across Cameroon and the rest of Africa.`,
        `Many of our sellers and buyers are in different cities and need reliable parcel and transport companies like ${name} to send their items.`,
        preview
          ? `We've prepared a free page for ${name}. It isn't published: see how it would look, and if you like it, click "Yes, publish my page": ${preview}`
          : `We'd like to invite you to list your parcel and transport services in our Services category, completely free: ${post}`,
        `If you'd like to talk about working together, just reply to this email.`,
        `Kind regards,\nThe MarketitNow team`,
      ];
  const footer = [
    fr ? "MarketitNow · marketitnow.net" : "MarketitNow · marketitnow.net",
    companyLine?.trim() || null,
    fr ? `Vous ne souhaitez plus recevoir nos messages ? Désinscription : ${optOut}` : `Don't want to hear from us again? Opt out: ${optOut}`,
  ].filter(Boolean) as string[];

  const text = `${paragraphs.join("\n\n")}\n\n--\n${footer.join("\n")}`;
  const linkify = (s: string) => escapeHtml(s).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, "<br>");
  const html =
    `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222">` +
    paragraphs.map((p) => `<p>${linkify(p)}</p>`).join("") +
    `<p style="margin-top:24px;font-size:12px;color:#777">${footer.map(linkify).join("<br>")}</p></div>`;

  return {
    subject: fr ? `Visibilité gratuite pour ${name} (colis et transport) sur MarketitNow` : `Free visibility for ${name}'s parcel and transport services on MarketitNow`,
    text,
    html,
    whatsapp: fr
      ? `Bonjour l'équipe ${name}, ici MarketitNow (marketitnow.net). Nous avons préparé une page gratuite pour vos services de colis et de transport, pour nos acheteurs et vendeurs au Cameroun. Elle n'est pas publiée : ${preview ?? SITE} Qui est la bonne personne pour en parler ?`
      : `Hello ${name} team, this is MarketitNow (marketitnow.net). We've prepared a free page for your parcel and transport services, for our buyers and sellers in Cameroon. It isn't published: ${preview ?? SITE} Who is the best person to talk to about this?`,
  };
}

// CSV import: a header row, then one lead per line. Columns (any order, case ignored):
// name (required), email, whatsapp, language (en/fr), cities (separated by ; or |), category,
// country (2 letters), source_url, notes. Quoted fields may hold commas.
export type LeadInput = {
  name: string;
  email: string | null;
  whatsapp_phone: string | null;
  language: LeadLanguage;
  cities: string[];
  category: string;
  country: string;
  source_url: string | null;
  notes: string | null;
};

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function toLeadInput(r: Record<string, string | undefined>): LeadInput | null {
  const name = r.name?.trim().slice(0, 200);
  if (!name) return null;
  const lang = r.language?.trim().toLowerCase();
  const country = (r.country?.trim().toUpperCase() || "CM").slice(0, 2);
  const source = r.source_url?.trim();
  return {
    name,
    email: normalizeEmail(r.email),
    whatsapp_phone: normalizeWhatsapp(r.whatsapp ?? r.whatsapp_phone),
    language: lang === "fr" ? "fr" : "en",
    // "Bamenda;Buea", "Bamenda|Buea" or a Postgres array "{Bamenda,Buea}".
    cities: (r.cities ?? "").replace(/^\{|\}$/g, "").split(/[;|]|,(?![^"]*")/).map((c) => c.replace(/^"|"$/g, "").trim()).filter(Boolean).slice(0, 30),
    category: r.category?.trim().slice(0, 60) || "transport_courier",
    country: /^[A-Z]{2}$/.test(country) ? country : "CM",
    source_url: source && /^https?:\/\//i.test(source) ? source.slice(0, 500) : null,
    notes: r.notes?.trim().slice(0, 2000) || null,
  };
}

export function parseLeadsCsv(csv: string): { leads: LeadInput[]; skipped: number } {
  const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { leads: [], skipped: 0 };
  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const leads: LeadInput[] = [];
  let skipped = 0;
  for (const line of lines.slice(1, 1001)) {
    const cells = splitCsvLine(line);
    // An unquoted comma in the last column (usually notes) makes extra cells: join them back.
    if (cells.length > header.length) cells.splice(header.length - 1, cells.length, cells.slice(header.length - 1).join(", "));
    const row = Object.fromEntries(header.map((h, i) => [h, cells[i]]));
    const lead = toLeadInput(row);
    if (lead && (lead.email || lead.whatsapp_phone)) leads.push(lead);
    else skipped++;
  }
  return { leads, skipped };
}
