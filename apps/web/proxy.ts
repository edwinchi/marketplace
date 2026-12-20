import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse, after } from "next/server";
import type { Database } from "./lib/supabase/database.types";

// require_login, remembered per warm server instance for SETTING_TTL_MS so anonymous page views
// don't each pay a database round trip. Trade-off: flipping the toggle in /admin takes effect
// within 30s instead of instantly. A failed/missing read is not cached and falls back to
// locked-down (true), matching the original behaviour.
const SETTING_TTL_MS = 30_000;
let cachedRequireLogin: { value: boolean; at: number } | null = null;

async function requireLoginSetting(supabase: ReturnType<typeof createServerClient<Database>>): Promise<boolean> {
  if (cachedRequireLogin && Date.now() - cachedRequireLogin.at < SETTING_TTL_MS) return cachedRequireLogin.value;
  const { data: setting, error } = await supabase.from("app_settings").select("value").eq("key", "require_login").maybeSingle();
  if (error || !setting) return true;
  const value = Boolean(setting.value ?? true); // same truthiness the old inline check used
  cachedRequireLogin = { value, at: Date.now() };
  return value;
}

// Keeps Supabase auth cookies fresh on every request — required because Server Components can't
// write cookies themselves (see the catch in lib/supabase/server.ts).
export async function proxy(request: NextRequest) {
  // A malformed %-escape in the address (e.g. /shop/%E0) made Next.js fail decoding the route
  // params and answer with a 500 error page. It's a bad request, so say so, cheaply, up front.
  try {
    decodeURIComponent(request.nextUrl.pathname);
  } catch {
    return new NextResponse("Bad request", { status: 400, headers: { "content-type": "text/plain; charset=utf-8" } });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Touching getUser() is what actually triggers the token refresh — do not remove.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // "Last seen" on this user's ads (lib/seller-trust.ts): page loads only, after the response, at
  // most once per 10 minutes, best-effort. Done here rather than during rendering: an after() in a
  // render made every later cookies() call in that render fail ("cookies() inside after()").
  if (user && request.method === "GET" && request.headers.get("accept")?.includes("text/html")) {
    const userId = user.id;
    after(async () => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !key) return;
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      await fetch(`${url}/rest/v1/profiles?auth_user_id=eq.${userId}&or=(last_seen_at.is.null,last_seen_at.lt.${tenMinutesAgo})`, {
        method: "PATCH",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ last_seen_at: new Date().toISOString() }),
      }).catch(() => {});
    });
  }

  // Whether sign-in is required just to browse (vs. only to post/message/etc.) is a runtime
  // toggle now — flip it from /admin without a deploy. Defaults to locked-down (true) if the
  // settings row is ever missing/unreadable, matching the original pre-toggle behavior.
  // /admin is exempt from this blanket redirect (not from auth itself) so an anonymous visitor
  // sees the dedicated admin login screen at /admin instead of bouncing to the public /login page
  // -- app/admin/page.tsx still does its own getCurrentUserAndProfile()+isAdminEmail() check and
  // shows the dashboard to nobody else.
  // /api is exempt for a real reason, not just convenience: confirmed live that Stripe's webhook
  // (the only route under here) was being redirected to /login on every single delivery attempt --
  // Stripe doesn't have a browser session and never will, so every webhook this project has ever
  // sent (payments, subscription updates, Connect account status) was silently dropped before it
  // ever reached the route's own signature check. API routes authenticate themselves (this one via
  // the Stripe signature, same as any future one should), not via this cookie-based gate.
  // The app-install files (/app page, manifest, service worker, its offline page, and
  // /.well-known for Android app-link verification) must be reachable signed-out: a browser
  // fetching the manifest or sw.js gets the /login redirect instead, so the site silently wasn't
  // installable for anyone not already signed in.
  const PUBLIC_PATHS = ["/about", "/login", "/signup", "/forgot-password", "/reset-password", "/auth", "/help", "/terms", "/privacy", "/data-deletion", "/cookies", "/billing", "/candidate-privacy", "/copyright", "/documents", "/safety", "/welcome", "/admin", "/partners", "/travel", "/api", "/robots.txt", "/sitemap.xml", "/app", "/manifest.webmanifest", "/sw.js", "/offline.html", "/.well-known"];
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // The setting only matters for a signed-out visitor on a non-public page, so only then is it read
  // (it used to be a database round trip on every request, signed-in users and public pages
  // included, before any page could start rendering).
  if (!user && !isPublic && (await requireLoginSetting(supabase))) {
    const loginUrl = new URL("/login", request.url);
    // pathname alone drops the query string -- confirmed live: a signed-in user bounced here
    // mid-way through /listings/new/details?title=...&category=... (a session hiccup, not a data
    // bug -- that category was independently confirmed valid) got sent back to plain
    // /listings/new/details with no title/category, which redirects to step 1 and throws away
    // their already-AI-drafted title/description. Preserving the full path+search means logging
    // back in returns them to the exact page they were on, not just the right route.
    loginUrl.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
