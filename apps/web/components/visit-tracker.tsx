"use client";

import { useEffect } from "react";
import { detectVisitSource } from "@/lib/visit-source";

// Fires once per page load, mounted once in the root layout so it covers every real page render
// site-wide. keepalive lets the request finish even if the visitor navigates away or closes the
// tab immediately -- otherwise a fast bounce would silently undercount. Renders nothing; this is
// pure telemetry, see app/api/track-visit/route.ts for what actually decides whether it's a new
// count for today. It also sends where the visitor came from (lib/visit-source.ts).
export function VisitTracker() {
  useEffect(() => {
    const found = detectVisitSource(window.location.search, document.referrer, window.location.hostname.replace(/^www\./, ""));
    fetch("/api/track-visit", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(found ?? {}),
    }).catch(() => {});
  }, []);
  return null;
}
