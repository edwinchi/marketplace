// Resend transactional email -- a thin REST wrapper (no SDK dependency, same reasoning as
// lib/rdw.ts/lib/regcheck.ts avoiding one) gated by RESEND_API_KEY, matching lib/stripe.ts's
// graceful-degradation pattern: missing key means the feature stays honestly off, not broken.
//
// Verified live before wiring this into any feature: the sandbox sender (onboarding@resend.dev)
// can only deliver to the Resend account's own registered address without a verified custom
// domain -- confirmed via a real 403 ("You can only send testing emails to your own email
// address") followed by a real successful send (returned a real message id) once pointed at that
// address. Swap `from` for a verified marketitnow.net address in the Resend dashboard to lift that
// restriction.
export function isResendConfigured(): boolean {
  return !!process.env.RESEND_API_KEY;
}

// Mail to users (saved-search digests, unread-message reminders -- app/api/cron/send-emails) only
// goes out once RESEND_FROM_EMAIL names a sender on a domain verified in Resend, e.g.
// "MarketitNow <noreply@marketitnow.net>". The sandbox sender can't reach anyone but the account
// owner, so without it those emails are skipped entirely rather than failing one by one.
export function isUserEmailConfigured(): boolean {
  return isResendConfigured() && !!process.env.RESEND_FROM_EMAIL;
}

// Like sendEmail, but says why Resend refused (partner outreach shows it to the admin).
export async function sendEmailWithReason(params: Parameters<typeof sendEmail>[0]): Promise<{ ok: boolean; error?: string }> {
  const r = await resendApi("/emails", {
    method: "POST",
    body: JSON.stringify({
      from: params.from ?? process.env.RESEND_FROM_EMAIL,
      to: params.to,
      subject: params.subject,
      html: params.html,
      ...(params.replyTo ? { reply_to: params.replyTo } : {}),
    }),
  });
  if (r.ok) return { ok: true };
  const error = resendError(r);
  console.error("Resend refused an email:", r.status, error);
  return { ok: false, error };
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: { filename: string; content: string }[]; // content: base64, no data: prefix
  from?: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: params.from ?? process.env.RESEND_FROM_EMAIL ?? "MarketitNow Feedback <onboarding@resend.dev>",
      to: params.to,
      subject: params.subject,
      html: params.html,
      ...(params.replyTo ? { reply_to: params.replyTo } : {}),
      ...(params.attachments?.length ? { attachments: params.attachments } : {}),
    }),
  });
  return res.ok;
}

// Sending-domain setup for partner outreach (owner, 2026-12-20): lets the admin register the
// outreach domain in Resend from /admin/partners, using the live RESEND_API_KEY, instead of the
// Resend dashboard. Resend answers with the DNS records to add (MX, SPF, DKIM); "verify" asks it to
// check them. A sending-only key can't manage domains: the error says so.
export const OUTREACH_DOMAIN = "mail.marketitnow.net";

export type ResendDnsRecord = { record: string; name: string; type: string; value: string; priority?: number; status?: string; ttl?: string };
export type ResendDomain = { id: string; name: string; status: string; region?: string; records?: ResendDnsRecord[] };

async function resendApi(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; body: Record<string, unknown> | null }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, status: 0, body: { message: "RESEND_API_KEY is not set" } };
  try {
    const res = await fetch(`https://api.resend.com${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: res.ok, status: res.status, body };
  } catch (err) {
    return { ok: false, status: 0, body: { message: err instanceof Error ? err.message : "network error" } };
  }
}

function resendError(r: { status: number; body: Record<string, unknown> | null }): string {
  const msg = typeof r.body?.message === "string" ? r.body.message : `HTTP ${r.status}`;
  return r.status === 401 || /restricted/i.test(msg) ? `${msg} (the RESEND_API_KEY in Vercel needs full access to manage domains)` : msg;
}

export async function findResendDomain(name = OUTREACH_DOMAIN): Promise<{ domain: ResendDomain | null; error?: string }> {
  const list = await resendApi("/domains");
  if (!list.ok) return { domain: null, error: resendError(list) };
  const found = ((list.body?.data as ResendDomain[] | undefined) ?? []).find((d) => d.name === name);
  if (!found) return { domain: null };
  const one = await resendApi(`/domains/${found.id}`);
  return one.ok ? { domain: one.body as unknown as ResendDomain } : { domain: found };
}

export async function createResendDomain(name = OUTREACH_DOMAIN): Promise<{ domain: ResendDomain | null; error?: string }> {
  const existing = await findResendDomain(name);
  if (existing.error || existing.domain) return existing;
  const r = await resendApi("/domains", { method: "POST", body: JSON.stringify({ name, region: "eu-west-1" }) });
  return r.ok ? { domain: r.body as unknown as ResendDomain } : { domain: null, error: resendError(r) };
}

export async function verifyResendDomain(id: string): Promise<{ error?: string }> {
  const r = await resendApi(`/domains/${id}/verify`, { method: "POST" });
  return r.ok ? {} : { error: resendError(r) };
}
