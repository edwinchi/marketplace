import { NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/service";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";

// Counts a real, distinct-per-day visitor for the admin dashboard's "visitors today" stat (see
// lib/admin-stats.ts) -- deliberately NOT done in proxy.ts (middleware), which runs on every
// request site-wide including the Stripe webhook; a bug there once silently broke every webhook
// this project ever sent, so new site-wide logic goes in an isolated route instead, never touching
// that file. A tiny client beacon (components/visit-tracker.tsx) posts here once per page load;
// this route decides whether that visit is actually new for today.
//
// Since 2026-12-18 it also records WHERE visitors come from (lib/visit-source.ts: WhatsApp,
// Facebook, email...) and their country, per day (visit_source_counts, migration 20260101011700),
// and remembers the first channel for 30 days so it can be saved on the profile after sign-up
// (profiles.signup_source). No visitor identifier is stored anywhere.
const SEEN_TODAY_COOKIE = "afrodeals_seen_today";
const FIRST_SOURCE_COOKIE = "mn_src"; // "source|campaign", first non-direct channel, 30 days
const ATTRIBUTED_COOKIE = "mn_attrib"; // set once the member's signup source has been handled

const tidy = (v: unknown, max: number) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, max) : "");

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const body = (await request.json().catch(() => null)) as { source?: unknown; campaign?: unknown } | null;
    const source = tidy(body?.source, 40); // "" = an internal click, not a new arrival
    const campaign = tidy(body?.campaign, 60);
    const country = tidy((await headers()).get("x-vercel-ip-country"), 2).toUpperCase();
    const secure = process.env.NODE_ENV === "production";

    // Remember the first real channel (not "direct") for 30 days.
    if (source && source !== "direct" && !cookieStore.get(FIRST_SOURCE_COOKIE)) {
      cookieStore.set(FIRST_SOURCE_COOKIE, `${source}|${campaign}`, { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax", secure, httpOnly: true });
    }

    // Signed in, came through a channel, not handled yet: save that channel on a NEW member's
    // profile (created in the last 7 days; older members joined before this existed). Only when
    // a Supabase session cookie is present, so anonymous visitors never cost an auth lookup.
    const firstSource = cookieStore.get(FIRST_SOURCE_COOKIE)?.value ?? (source && source !== "direct" ? `${source}|${campaign}` : null);
    const hasSession = cookieStore.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
    if (firstSource && hasSession && !cookieStore.get(ATTRIBUTED_COOKIE)) {
      const { data: { user } } = await (await createClient()).auth.getUser();
      if (user) {
        const [src, camp] = firstSource.split("|");
        const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
        const { error } = await createServiceClient()
          .from("profiles")
          .update({ signup_source: src, signup_campaign: camp || null })
          .eq("auth_user_id", user.id)
          .is("signup_source", null)
          .gte("created_at", since);
        if (error) console.error("Failed to save signup source:", error.message);
        else cookieStore.set(ATTRIBUTED_COOKIE, "1", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", secure, httpOnly: true });
      }
    }

    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD, UTC
    const seenToday = cookieStore.get(SEEN_TODAY_COOKIE)?.value;
    if (seenToday === today) return new NextResponse(null, { status: 204 });
    // A script that drops the cookie could otherwise inflate the counts at will: one IP counts at
    // most 300 new visits an hour (high, because mobile networks put many users behind one IP).
    if (!(await checkRateLimit(`track-visit:${clientIpFromHeaders(await headers())}`, 300, 3600))) return new NextResponse(null, { status: 204 });

    const supabase = createServiceClient();
    const [{ error }, { error: sourceError }] = await Promise.all([
      supabase.rpc("increment_daily_visitor_count", { p_day: today }),
      supabase.rpc("increment_visit_source", { p_day: today, p_source: source || "direct", p_campaign: campaign, p_country: country }),
    ]);
    if (error) console.error("Failed to record daily visitor count:", error);
    if (sourceError) console.error("Failed to record visit source:", sourceError.message);

    cookieStore.set(SEEN_TODAY_COOKIE, today, { path: "/", maxAge: 60 * 60 * 24 });
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    // Best-effort telemetry -- never worth surfacing an error to the visitor over this.
    console.error("track-visit failed:", err);
    return new NextResponse(null, { status: 204 });
  }
}
