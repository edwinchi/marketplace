"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { createServiceClient } from "@/lib/supabase/service";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { parseTradeSignup, type SignupError } from "@/lib/trade-signups";

export type SignupState = { sent: boolean; error: SignupError | "busy" | "failed" | null };

const LANGS = ["en", "nl", "fr", "ar", "zh"] as const;

// /list-your-service: a tradesperson asks for a free listing. Public and unauthenticated, so it is
// rate-limited per IP and has a hidden field bots fill in. Stored with the service-role client in
// trade_signups (RLS denies everyone else); the admin reads them under /admin/partners.
export async function submitTradeSignup(_prev: SignupState, formData: FormData): Promise<SignupState> {
  if (String(formData.get("website") ?? "").trim()) return { sent: true, error: null };
  const ip = clientIpFromHeaders(await headers());
  if (!(await checkRateLimit(`trade-signup:${ip}`, 5, 3600))) return { sent: false, error: "busy" };

  const parsed = parseTradeSignup((name) => formData.get(name));
  if (!parsed.ok) return { sent: false, error: parsed.error };

  const locale = await getLocale().catch(() => "en");
  const language = (LANGS as readonly string[]).includes(locale) ? locale : "en";
  const supabase = createServiceClient();
  let { error } = await supabase.from("trade_signups").insert({ ...parsed.row, language });
  // Until the campaign column migration (20260101012600) has run, save without it rather than lose the sign-up.
  if (error && /campaign/.test(error.message)) {
    const withoutCampaign: Omit<typeof parsed.row, "campaign"> & { campaign?: string | null } = { ...parsed.row };
    delete withoutCampaign.campaign;
    ({ error } = await supabase.from("trade_signups").insert({ ...withoutCampaign, language }));
  }
  if (error) {
    console.error("submitTradeSignup: insert failed", error.message);
    return { sent: false, error: "failed" };
  }
  return { sent: true, error: null };
}
