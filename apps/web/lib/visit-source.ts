// Which marketing channel a visit came from: the link's own tag (?utm_source=whatsapp, which our
// share buttons add and which you put on links in emails), otherwise the referring site. WhatsApp
// and email apps usually send no referrer at all, so untagged links from them show as "direct".
export type VisitSource = { source: string; campaign: string };

const REFERRERS: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "whatsapp"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "x"],
  [/(^|\.)linkedin\.com$/, "linkedin"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)(mail\.google\.com|outlook\.live\.com|mail\.yahoo\.com)$/, "email"],
];

const clean = (s: string | null | undefined, max: number) =>
  (s ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max);

// null = an internal click (moving around the site), which isn't a new arrival.
export function detectVisitSource(search: string, referrer: string, ownHost: string): VisitSource | null {
  const params = new URLSearchParams(search);
  const tagged = clean(params.get("utm_source") ?? params.get("src"), 40);
  const campaign = clean(params.get("utm_campaign"), 60);
  if (tagged) return { source: tagged, campaign };
  if (!referrer) return { source: "direct", campaign };
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return { source: "direct", campaign };
  }
  if (host === ownHost || host.endsWith(`.${ownHost}`)) return null;
  // Email check first: mail.google.com would otherwise count as Google search.
  for (const [re, name] of [...REFERRERS].reverse()) if (re.test(host)) return { source: name, campaign };
  return { source: clean(host.replace(/^www\./, ""), 40) || "other", campaign };
}

// Adds our tag to a link we hand out (share buttons), keeping any existing query.
export function withSource(url: string, source: string): string {
  const u = new URL(url);
  u.searchParams.set("utm_source", source);
  return u.toString();
}
