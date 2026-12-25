import { describe, expect, it } from "vitest";
import { parseTradeSignup } from "@/lib/trade-signups";

const valid: Record<string, string> = {
  situation: "solo", outcome: "more_calls", obstacle: "lead_costs", budget: "25_50",
  business: "Loodgietersbedrijf Jansen", trade: "Plumber", city: "Zwolle", country: "NL",
  phone: "+31 6 1234 5678", email: "Info@Jansen.nl", consent: "on", notes: "24/7 emergencies",
};
const form = (over: Record<string, string | undefined> = {}) => (name: string) => ({ ...valid, ...over })[name];

describe("parseTradeSignup", () => {
  it("accepts a complete sign-up and tidies it", () => {
    const r = parseTradeSignup(form());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.row).toMatchObject({ email: "info@jansen.nl", country: "NL", partner_interest: false, notes: "24/7 emergencies" });
  });

  it("says which field to fix", () => {
    expect(parseTradeSignup(form({ situation: "boss" }))).toEqual({ ok: false, error: "situation" });
    expect(parseTradeSignup(form({ budget: undefined }))).toEqual({ ok: false, error: "budget" });
    expect(parseTradeSignup(form({ business: "  " }))).toEqual({ ok: false, error: "business" });
    expect(parseTradeSignup(form({ phone: "12" }))).toEqual({ ok: false, error: "phone" });
    expect(parseTradeSignup(form({ email: "nope" }))).toEqual({ ok: false, error: "email" });
  });

  it("needs consent to be contacted", () => {
    expect(parseTradeSignup(form({ consent: undefined }))).toEqual({ ok: false, error: "consent" });
  });

  it("keeps optional answers optional", () => {
    const r = parseTradeSignup(form({ notes: "", country: "other", partner: "on" }));
    expect(r.ok && r.row).toMatchObject({ notes: null, country: null, partner_interest: true });
  });
});

describe("campaign", () => {
  it("keeps a clean ad campaign name and drops anything else", () => {
    const ok = parseTradeSignup(form({ campaign: "vakmensen-nl" }));
    expect(ok.ok && ok.row.campaign).toBe("vakmensen-nl");
    const bad = parseTradeSignup(form({ campaign: "<script>" }));
    expect(bad.ok && bad.row.campaign).toBe(null);
  });
});
