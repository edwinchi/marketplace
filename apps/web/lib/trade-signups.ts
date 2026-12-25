// Tradesperson sign-up (owner, 2026-12-25): the answers /list-your-service accepts and how a submission is checked.
// The ids match the check constraints in supabase/migrations/20260101012500_trade_signups.sql.

export const SITUATIONS = ["solo", "small_team", "company", "retiring"] as const;
export const OUTCOMES = ["more_calls", "online_page", "quiet_days", "expats"] as const;
export const OBSTACLES = ["lead_costs", "no_time", "language_tech", "word_of_mouth"] as const;
export const BUDGETS = ["free", "25_50", "50_150", "150_plus"] as const;
/** Countries offered as quick choices; anyone else picks "other" (stored as null). */
export const SIGNUP_COUNTRIES = ["NL", "BE", "FR", "DE", "CM"] as const;

export type TradeSignup = {
  situation: (typeof SITUATIONS)[number];
  outcome: (typeof OUTCOMES)[number];
  obstacle: (typeof OBSTACLES)[number];
  budget: (typeof BUDGETS)[number];
  notes: string | null;
  business_name: string;
  trade: string;
  city: string;
  country: string | null;
  phone: string;
  email: string;
  partner_interest: boolean;
  /** The ad campaign (utm_campaign) the visitor arrived from, if any. */
  campaign: string | null;
};

/** Which field is wrong, so the form can say what to fix in the visitor's language. */
export type SignupError = "situation" | "outcome" | "obstacle" | "budget" | "business" | "trade" | "city" | "phone" | "email" | "consent";

const pick = <T extends readonly string[]>(list: T, v: unknown): T[number] | null =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T[number]) : null;
const text = (v: unknown, max: number) =>
  String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** A campaign name as it may be stored: letters, digits, - and _ only, up to 60 characters. */
export const campaignOf = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(v) ? v : null);

/** Checks a submitted form. Returns the row to store, or the first field to fix. */
export function parseTradeSignup(get: (name: string) => unknown): { ok: true; row: TradeSignup } | { ok: false; error: SignupError } {
  const situation = pick(SITUATIONS, get("situation"));
  if (!situation) return { ok: false, error: "situation" };
  const outcome = pick(OUTCOMES, get("outcome"));
  if (!outcome) return { ok: false, error: "outcome" };
  const obstacle = pick(OBSTACLES, get("obstacle"));
  if (!obstacle) return { ok: false, error: "obstacle" };
  const budget = pick(BUDGETS, get("budget"));
  if (!budget) return { ok: false, error: "budget" };
  const business_name = text(get("business"), 200);
  if (!business_name) return { ok: false, error: "business" };
  const trade = text(get("trade"), 80);
  if (!trade) return { ok: false, error: "trade" };
  const city = text(get("city"), 120);
  if (!city) return { ok: false, error: "city" };
  const phone = text(get("phone"), 40);
  if (phone.replace(/\D/g, "").length < 6) return { ok: false, error: "phone" };
  const email = text(get("email"), 254).toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, error: "email" };
  if (get("consent") !== "on") return { ok: false, error: "consent" };
  const notes = text(get("notes"), 1000) || null;
  return {
    ok: true,
    row: { situation, outcome, obstacle, budget, notes, business_name, trade, city, country: pick(SIGNUP_COUNTRIES, get("country")), phone, email, partner_interest: get("partner") === "on", campaign: campaignOf(get("campaign")) },
  };
}
