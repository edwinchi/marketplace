import path from "path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

// output: "standalone" produces the self-contained server.js + pruned node_modules that the Plesk
// FTP deploy needs (agents.md §11), since there's no server-side `npm install`/build step there.
// Vercel needs the exact opposite: it builds its own serverless functions from Next's regular
// output, and standalone mode's self-contained shape actively confuses Vercel's routing in a
// monorepo -- confirmed live, a build that succeeded with standalone on still 404'd on every route
// once deployed. Vercel sets its own VERCEL env var during every build, so that's what gates this.
const isVercel = !!process.env.VERCEL;

// The image optimizer may only fetch from THIS project's Supabase Storage. It used to allow
// `*.supabase.co`, i.e. any stranger's Supabase bucket could be pulled through /_next/image on our
// domain (bandwidth abuse, and the input path for the Next 16.0–16.4.0 SVG optimizer RCE,
// GHSA-2464-fhr4-w9xw). Taken from the env so a project move needs no code change. Failing the
// build is better than shipping a site where every listing photo silently 400s.
const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();
if (isVercel && !supabaseHost) throw new Error("NEXT_PUBLIC_SUPABASE_URL is missing: listing photos would not load");

const nextConfig: NextConfig = {
  // Security audit 2026-12-25: do not announce the framework in an X-Powered-By header.
  poweredByHeader: false,
  ...(isVercel
    ? {}
    : {
        output: "standalone" as const,
        // This is a monorepo (repo root -> apps/web) — without this, Next's file-tracing step
        // doesn't reliably know where the true project root is when the build runs from apps/web
        // specifically, and can emit an incomplete .next/ output — confirmed live: a local build
        // matching Vercel's Root Directory setup failed with ENOENT on
        // .next/next-server.js.nft.json, a trace file that should exist but didn't. Only relevant
        // to the standalone/Plesk path; Vercel resolves its own monorepo root from its Root
        // Directory project setting and doesn't need this.
        outputFileTracingRoot: path.join(__dirname, "../.."),
      }),
  experimental: {
    // Next's default Server Action body cap is 1MB — fine for text fields, but createListing's
    // form submits real photo files (up to MAX_PHOTOS=24, components/listings/photo-upload.tsx)
    // as part of the same FormData. Once multi-photo upload actually worked (agents.md §12), even
    // 2-3 real phone photos routinely exceeded 1MB and the whole submission failed with "Body
    // exceeded 1 MB limit" — not a fake/theoretical limit, a real user hit this. 50mb comfortably
    // covers a full 24-photo listing at a few MB each without leaving the limit effectively
    // unbounded.
    serverActions: { bodySizeLimit: "50mb" },
  },
  images: {
    // AVIF first (about 20-30% smaller than WebP at the same quality), WebP for the browsers
    // that can't decode it. 85 is for the hero backdrops (components/hero-backdrop.tsx), whose
    // fine detail shows at 75; everything else keeps the default 75.
    formats: ["image/avif", "image/webp"],
    qualities: [75, 85],
    remotePatterns: [
      // Demo/seed listing photos (scripts/seed-demo-listings.mjs) — remove once real listing
      // photo uploads exist and demo data is gone.
      { protocol: "https", hostname: "images.unsplash.com" },
      // Real listing photos (this project's Supabase Storage public URLs only, see supabaseHost).
      ...(supabaseHost
        ? [{ protocol: "https" as const, hostname: supabaseHost, pathname: "/storage/v1/object/public/**" }]
        : []),
    ],
  },
  // No security headers existed at all before this -- confirmed live (curl -I marketitnow.net had
  // none of these). CSP is the one genuinely risky one to get wrong (a too-strict policy silently
  // breaks real functionality) -- confirmed live even after scoping this to exactly what a grep
  // for every https:// URL in the codebase turned up: the listing page's pickup-location map is a
  // plain Google Maps iframe embed (www.google.com/maps?...&output=embed), not something grep
  // catches as cleanly as a fetch() URL, and it got silently blocked by the first version of this
  // policy until a live Playwright console-error pass caught it. (NEXT_PUBLIC_MAPBOX_TOKEN exists
  // in Vercel's env but is never actually referenced anywhere in this codebase -- leftover from an
  // abandoned integration, not a real dependency; left out of this policy on purpose.)
  headers: async () => [
    {
      // Always revalidated, so a fixed or updated service worker reaches users on their next visit
      // instead of an old copy lingering in a browser or CDN cache.
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
    },
    {
      source: "/:path*",
      headers: [
        // 2 years, includes subdomains -- safe to set unconditionally since the site has been
        // HTTPS-only on Vercel from day one; there's no live HTTP variant this could break.
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        // SAMEORIGIN, not DENY -- Stripe Checkout/Connect return-navigations are same-origin, and
        // DENY would be strictly safer but has a real chance of breaking one of those without a
        // way to verify every embed path from here.
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        // Turn off browser features the app never uses, so injected or embedded code can't ask for
        // them either. Photo capture uses <input capture="environment">, which opens the OS camera
        // app and needs no camera permission; share/clipboard stay allowed for this origin by
        // default. payment= keeps Stripe.js's wallet buttons working.
        {
          key: "Permissions-Policy",
          value: 'camera=(), microphone=(), geolocation=(), usb=(), browsing-topics=(), payment=(self "https://js.stripe.com")',
        },
        {
          key: "Content-Security-Policy",
          value: [
            "default-src 'self'",
            // 'unsafe-inline'/'unsafe-eval' on scripts is broader than ideal, but Next.js's own
            // inline hydration scripts need it -- a nonce-based CSP is the tighter fix, and a real
            // enough restructuring (every inline script in the app would need it threaded through)
            // that it belongs in its own follow-up, not bundled into this first pass of "no
            // headers at all" -> "a real, working CSP". challenges.cloudflare.com is Turnstile
            // (components/turnstile-widget.tsx) -- bot protection on signup and posting a listing.
            // 'unsafe-eval' only in development (React's dev build and Turbopack HMR use eval);
            // production Next.js, Stripe.js and Turnstile don't, so live pages no longer allow
            // eval() to run injected strings. Verified 2026-11-06 with a production build: no CSP
            // violations on home, a listing, signup (Turnstile) or login.
            `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"} https://js.stripe.com https://challenges.cloudflare.com`,
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
            "font-src 'self' https://fonts.gstatic.com",
            `img-src 'self' data: blob: ${supabaseHost ? `https://${supabaseHost}` : "https://*.supabase.co"} https://images.unsplash.com`,
            // wss:// for Supabase Realtime (live messages, notifications, unread counts): an
            // https:// source doesn't cover WebSockets, so the browser blocked every realtime
            // connection (found 2026-11-07; the page fell back to showing updates on reload only).
            // Own project only, same as the image proxy.
            `connect-src 'self' ${supabaseHost ? `https://${supabaseHost} wss://${supabaseHost}` : "https://*.supabase.co"} https://api.stripe.com https://challenges.cloudflare.com`,
            "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://connect.stripe.com https://www.google.com https://challenges.cloudflare.com",
            "object-src 'none'",
            "base-uri 'self'",
            // Forms may only post to this site (and Stripe's hosted pages, which some actions
            // redirect to after a form post); the site may only be framed by itself.
            `form-action 'self'${supabaseHost ? ` https://${supabaseHost}` : ""} https://checkout.stripe.com https://billing.stripe.com https://connect.stripe.com https://accounts.google.com https://www.facebook.com`,
            "frame-ancestors 'self'",
          ].join("; "),
        },
      ],
    },
  ],
  redirects: async () => {
    // Final step of the afrodeals.net -> marketitnow.net domain migration (agents.md §13). This
    // must stay off (returns []) until marketitnow.net is fully verified: attached as a domain on
    // the Vercel project, and added to Supabase Auth's Redirect URLs allow-list + Google Cloud
    // Console's OAuth redirect URIs. Flipping it on before then would redirect 100% of
    // afrodeals.net's live traffic to a domain that isn't serving anything yet, taking the whole
    // site down. Enable by setting REDIRECT_AFRODEALS_TO_MARKETITNOW=1 in Vercel's Production env
    // vars and redeploying — do not remove this gate, just satisfy it.
    if (!process.env.REDIRECT_AFRODEALS_TO_MARKETITNOW) return [];
    return [
      {
        source: "/:path*",
        has: [{ type: "host" as const, value: "afrodeals.net" }],
        destination: "https://marketitnow.net/:path*",
        permanent: true,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
