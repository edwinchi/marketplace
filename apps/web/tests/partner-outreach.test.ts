import { describe, expect, it } from "vitest";
import { buildListingDraft, buildPitch, normalizeEmail, normalizeWhatsapp, optOutToken, parseLeadsCsv, previewToken, validOptOutToken, validPreviewToken, whatsappUrl } from "@/lib/partner-outreach";

describe("WhatsApp numbers and links", () => {
  it("keeps digits with the country code, whatever people paste", () => {
    expect(normalizeWhatsapp("+237 6 73 00 08 00")).toBe("237673000800");
    expect(normalizeWhatsapp("00237-673-000-800")).toBe("237673000800");
    expect(normalizeWhatsapp("237673000800")).toBe("237673000800");
    expect(normalizeWhatsapp("12345")).toBeNull();
    expect(normalizeWhatsapp("")).toBeNull();
  });
  it("builds a wa.me link with a slash and an encoded message", () => {
    expect(whatsappUrl("237673000800", "Hello & bonjour")).toBe("https://wa.me/237673000800?text=Hello%20%26%20bonjour");
  });
});

describe("emails", () => {
  it("normalizes valid addresses and drops the rest", () => {
    expect(normalizeEmail(" Info@Camerbus.com ")).toBe("info@camerbus.com");
    expect(normalizeEmail("not an email")).toBeNull();
  });
});

describe("opt-out links", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("accept only the token for that lead", () => {
    const t = optOutToken(id, "secret");
    expect(validOptOutToken(id, t, "secret")).toBe(true);
    expect(validOptOutToken("22222222-2222-4222-8222-222222222222", t, "secret")).toBe(false);
    expect(validOptOutToken(id, t, "other")).toBe(false);
    expect(validOptOutToken(id, null, "secret")).toBe(false);
    expect(validOptOutToken(id, t, "")).toBe(false);
  });
});

describe("the pitch", () => {
  it("is in the lead's language, with who we are and the opt-out link", () => {
    const en = buildPitch("Amour Mezam", "en", "https://marketitnow.net/partners/opt-out?id=x&t=y", "MarketitNow, KVK 00000000");
    expect(en.subject).toContain("Amour Mezam");
    expect(en.text).toContain("Hello Amour Mezam team");
    expect(en.text).toContain("Opt out: https://marketitnow.net/partners/opt-out?id=x&t=y");
    expect(en.text).toContain("KVK 00000000");
    expect(en.html).toContain('<a href="https://marketitnow.net/listings/new">');
    const fr = buildPitch("Buca Voyages", "fr", "https://o");
    expect(fr.text).toContain("Bonjour l'équipe Buca Voyages");
    expect(fr.text).toContain("Désinscription : https://o");
    expect(fr.whatsapp).toContain("Bonjour");
  });
  it("escapes names in the HTML", () => {
    expect(buildPitch("<b>X</b>", "en", "https://o").html).not.toContain("<b>X</b>");
  });
});

describe("CSV import", () => {
  // The seed file exactly as pasted: Postgres-style city lists, a status column and an unquoted
  // comma in one note.
  const seed = `name,category,country,cities,email,whatsapp_phone,language,status,notes
Amour Mezam Express,transport_courier,CM,"{Bamenda,Yaoundé,Douala,Buea,Limbe,Kumbo}",contact@amourmezam.com,237233363755,en,new,North-West major operator; verify active schedules
Buca Voyages,transport_courier,CM,"{Yaoundé,Douala,Ebolowa,Sangmélima}",contact@bucavoyages.cm,237695478893,fr,new,Centre, Littoral & South routes
United Express,transport_courier,CM,"{Douala,Yaoundé}",,237676760505,fr,new,No public email; reach via WhatsApp or site form
No Contact Ltd,transport_courier,CM,"{Douala}",,,en,new,nothing
,transport_courier,CM,,x@y.cm,,en,new,no name`;

  it("reads every usable row", () => {
    const { leads, skipped } = parseLeadsCsv(seed);
    expect(leads.map((l) => l.name)).toEqual(["Amour Mezam Express", "Buca Voyages", "United Express"]);
    expect(skipped).toBe(2);
    expect(leads[0].cities).toEqual(["Bamenda", "Yaoundé", "Douala", "Buea", "Limbe", "Kumbo"]);
    expect(leads[0].whatsapp_phone).toBe("237233363755");
    expect(leads[1]).toMatchObject({ language: "fr", notes: "Centre, Littoral & South routes" });
    expect(leads[2]).toMatchObject({ email: null, whatsapp_phone: "237676760505" });
  });
  it("accepts ; separated cities and quoted commas", () => {
    const { leads } = parseLeadsCsv(`name,email,whatsapp,cities,source_url\n"Example, Ltd",a@b.cm,+237 600 000 000,Douala;Yaoundé,https://b.cm/contact`);
    expect(leads[0]).toMatchObject({ name: "Example, Ltd", cities: ["Douala", "Yaoundé"], source_url: "https://b.cm/contact", whatsapp_phone: "237600000000" });
  });
});

describe("private previews", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it("are signed per lead, and an opt-out token doesn't open a preview (or the other way round)", () => {
    expect(validPreviewToken(id, previewToken(id, "k"), "k")).toBe(true);
    expect(validPreviewToken(id, optOutToken(id, "k"), "k")).toBe(false);
    expect(validOptOutToken(id, previewToken(id, "k"), "k")).toBe(false);
    expect(validPreviewToken("22222222-2222-4222-8222-222222222222", previewToken(id, "k"), "k")).toBe(false);
  });
  it("show a plain, factual page in the lead's language, with nothing said on their behalf", () => {
    const en = buildListingDraft({ name: "Amour Mezam Express", language: "en", cities: ["Bamenda", "Douala"], email: "contact@amourmezam.com", whatsapp_phone: "237233363755" });
    expect(en.title).toBe("Amour Mezam Express – Intercity transport and parcel delivery");
    expect(en.description).toContain("Cities served: Bamenda, Douala.");
    expect(en.description).toContain("WhatsApp: +237233363755\nE-mail: contact@amourmezam.com");
    expect(`${en.title} ${en.description}`).not.toMatch(/official|on behalf/i);
    const fr = buildListingDraft({ name: "Buca Voyages", language: "fr", cities: [], email: null, whatsapp_phone: null });
    expect(fr.title).toContain("Transport interurbain");
    expect(fr.description).toContain("Villes desservies : Cameroun.");
    expect(fr.description).not.toContain("Contact");
  });
  it("are linked from the email and WhatsApp text, which say the page isn't published", () => {
    const p = buildPitch("Finexs Voyages", "fr", "https://o", null, "https://marketitnow.net/partners/preview?id=x&t=y");
    expect(p.text).toContain("Elle n'est pas publiée");
    expect(p.text).toContain("https://marketitnow.net/partners/preview?id=x&t=y");
    expect(p.whatsapp).toContain("https://marketitnow.net/partners/preview?id=x&t=y");
    const en = buildPitch("Nso Boyz Express", "en", "https://o", null, "https://p");
    expect(en.text).toContain("It isn't published");
    expect(en.html).toContain('<a href="https://p">');
  });
});
