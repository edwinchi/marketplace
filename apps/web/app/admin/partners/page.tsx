import { redirect } from "next/navigation";
import Link from "next/link";
import { Handshake, Mail, MessageCircle, AlertTriangle } from "lucide-react";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { isAdminEmail } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { OUTREACH_DOMAIN, findResendDomain, isResendConfigured } from "@/lib/resend";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LEAD_STATUSES, OUTREACH_DAILY_LIMIT, dailyWindowStart, buildPitch, optOutUrl, previewUrl, whatsappUrl } from "@/lib/partner-outreach";
import { addLead, importLeads, markWhatsappSent, publishLeadListing, saveLeadNotes, sendLeadEmail, setLeadStatus, setupSendingDomain, toggleTravelListed, verifySendingDomain } from "./actions";

// Outreach & partner CRM (lib/partner-outreach.ts): invite businesses to list on MarketitNow.
// Admin only, English only (like the rest of /admin). Email = one click per lead through Resend;
// WhatsApp = a pre-filled wa.me link the admin sends by hand, then marks as sent.

const STATUS_LABEL: Record<string, string> = {
  new: "New",
  emailed: "Emailed",
  whatsapp_sent: "WhatsApp sent",
  replied: "Replied",
  onboarded: "Onboarded",
  opted_out: "Opted out",
};

export default async function PartnersPage({ searchParams }: { searchParams: Promise<{ status?: string; msg?: string }> }) {
  const { user } = await getCurrentUserAndProfileForRender();
  if (!user || !isAdminEmail(user.email)) redirect("/admin");
  const { status, msg } = await searchParams;
  const filter = status && (LEAD_STATUSES as readonly string[]).includes(status) ? status : null;

  const supabase = createServiceClient();
  const since = dailyWindowStart();
  const [{ data: leads, error }, { count: sentToday }, { data: travelRows }] = await Promise.all([
    supabase.from("partner_leads").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("partner_leads").select("id", { count: "exact", head: true }).gte("last_emailed_at", since),
    // Booking/parcel requests sent through /travel, per company (no traveller details are stored).
    supabase.from("travel_requests").select("lead_id, kind").limit(20000),
  ]);
  // Sign-ups from /list-your-service (tradespeople asking for a free listing), newest first.
  const { data: signups } = await supabase.from("trade_signups").select("*").order("created_at", { ascending: false }).limit(100);
  const travelCount = new Map<string, { booking: number; parcel: number }>();
  for (const r of travelRows ?? []) {
    if (!r.lead_id) continue;
    const c = travelCount.get(r.lead_id) ?? { booking: 0, parcel: 0 };
    if (r.kind === "parcel") c.parcel++;
    else c.booking++;
    travelCount.set(r.lead_id, c);
  }
  const all = leads ?? [];
  const shown = filter ? all.filter((l) => l.status === filter) : all;
  const counts = Object.fromEntries(LEAD_STATUSES.map((s) => [s, all.filter((l) => l.status === s).length]));
  const emailReady = isResendConfigured() && !!process.env.OUTREACH_FROM_EMAIL;
  const publishReady = !!process.env.PARTNER_LISTINGS_PROFILE_ID;
  // Sending-domain status in Resend, shown until outreach email is set up.
  const resendDomain = !emailReady && isResendConfigured() ? await findResendDomain() : null;
  const left = Math.max(0, OUTREACH_DAILY_LIMIT - (sentToday ?? 0));

  const chip = (href: string, label: string, active: boolean) => (
    <Link
      key={href}
      href={href}
      className={`rounded-full border px-3 py-1 text-sm font-medium ${active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <Handshake className="size-6 text-primary-ink" /> Partner outreach
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Invite businesses to list on MarketitNow. Email them one at a time, then follow up on WhatsApp by hand.
          </p>
        </div>
        <Link href="/admin" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Back to dashboard
        </Link>
      </div>

      <section className="mb-8 rounded-lg border p-4">
        <h2 className="text-lg font-semibold">Trade sign-ups ({(signups ?? []).length})</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Tradespeople who asked for a free listing on /list-your-service. They agreed to be contacted about it; call, WhatsApp or email them to set it up.
        </p>
        {!(signups ?? []).length ? (
          <p className="mt-3 text-sm text-muted-foreground">No sign-ups yet.</p>
        ) : (
          <ul className="mt-3 divide-y">
            {(signups ?? []).map((s) => (
              <li key={s.id} className="flex flex-col gap-1 py-3 text-sm">
                <p className="font-medium">
                  {s.business_name} · {s.trade ?? "trade not given"} · {s.city}{s.country ? ` (${s.country})` : ""}
                  <span className="ml-2 text-xs text-muted-foreground">{s.created_at.slice(0, 10)} · {s.language}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {s.situation} · wants {s.outcome} · held back by {s.obstacle} · lead budget {s.budget}{s.partner_interest ? " · interested in partnering" : ""}{s.campaign ? ` · from ad campaign ${s.campaign}` : ""}
                </p>
                {s.notes && <p className="text-xs">{s.notes}</p>}
                <p className="flex flex-wrap gap-3 text-xs">
                  <a className="underline" href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>{s.phone}</a>
                  <a className="underline" href={`https://wa.me/${s.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">WhatsApp</a>
                  <a className="underline" href={`mailto:${s.email}`}>{s.email}</a>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && (
        <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          The partner_leads table isn&apos;t there yet. Run supabase/migrations/20260101012100_partner_leads.sql in the Supabase SQL editor.
        </p>
      )}
      {msg && <p className="mb-4 rounded-md border bg-muted/40 p-3 text-sm" role="status">{msg}</p>}

      <div className="mb-6 rounded-lg border p-4 text-sm">
        <p className="font-medium">Rules</p>
        <ul className="mt-1 list-disc pl-5 text-muted-foreground">
          <li>Only an organisation&apos;s own published address: check its website or official page, and note where you found it.</li>
          <li>
            At most {OUTREACH_DAILY_LIMIT} emails in 24 hours ({left} left now), one per lead per day. Every email carries an opt-out link; opted-out leads are never contacted again.
          </li>
          <li>Each email links to a private preview of the page we&apos;d publish. Nothing goes public until the business clicks &quot;Yes, publish my page&quot; there and you then click Publish page.</li>
          {!emailReady && <li className="text-destructive">Email is off: add OUTREACH_FROM_EMAIL (a sender on a domain verified in Resend) in Vercel.</li>}
          {!publishReady && <li className="text-destructive">Publishing is off: set PARTNER_LISTINGS_PROFILE_ID (the MarketitNow account that posts partner pages) in Vercel.</li>}
        </ul>
      </div>

      {!emailReady && (
        <div className="mb-6 rounded-lg border p-4 text-sm" data-testid="email-setup">
          <p className="font-medium">Email sending setup</p>
          {!isResendConfigured() ? (
            <p className="mt-1 text-destructive">RESEND_API_KEY isn&apos;t set in Vercel.</p>
          ) : resendDomain?.error ? (
            <p className="mt-1 text-destructive">Resend: {resendDomain.error}</p>
          ) : (
            <>
              <p className="mt-1 text-muted-foreground">
                {resendDomain?.domain
                  ? `${OUTREACH_DOMAIN} in Resend: ${resendDomain.domain.status}.`
                  : `${OUTREACH_DOMAIN} isn't in Resend yet.`}{" "}
                After it&apos;s verified, OUTREACH_FROM_EMAIL (e.g. partners@{OUTREACH_DOMAIN}) is set in Vercel and email switches on.
              </p>
              {resendDomain?.domain?.records?.length ? (
                <ul className="mt-2 font-mono text-xs">
                  {resendDomain.domain.records.map((r) => (
                    <li key={`${r.type}-${r.name}-${r.value}`} className="break-all">
                      {r.type} {r.name} {r.priority != null ? `${r.priority} ` : ""}{r.value} <span className="text-muted-foreground">({r.status ?? "?"})</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="mt-3 flex gap-2">
                {!resendDomain?.domain && (
                  <form action={setupSendingDomain}>
                    <Button type="submit" size="sm">Set up {OUTREACH_DOMAIN} in Resend</Button>
                  </form>
                )}
                {resendDomain?.domain && resendDomain.domain.status !== "verified" && (
                  <>
                    <form action={setupSendingDomain}>
                      <Button type="submit" variant="outline" size="sm">Save DNS records again</Button>
                    </form>
                    <form action={verifySendingDomain}>
                      <Button type="submit" size="sm">Verify</Button>
                    </form>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {chip("/admin/partners", `All (${all.length})`, !filter)}
        {LEAD_STATUSES.map((s) => chip(`/admin/partners?status=${s}`, `${STATUS_LABEL[s]} (${counts[s]})`, filter === s))}
      </div>

      {shown.length ? (
        <ul className="flex flex-col divide-y rounded-lg border" data-testid="leads">
          {shown.map((lead) => {
            const pitch = buildPitch(lead.name, lead.language === "fr" ? "fr" : "en", optOutUrl(lead.id), null, lead.listing_id ? null : previewUrl(lead.id));
            const optedOut = lead.status === "opted_out";
            const emailedToday = !!lead.last_emailed_at && lead.last_emailed_at > since;
            return (
              <li key={lead.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {lead.name}
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{STATUS_LABEL[lead.status] ?? lead.status}</span>
                    <span className="font-mono text-xs uppercase text-muted-foreground">{lead.language}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {lead.email ?? "No email"} · {lead.whatsapp_phone ? `+${lead.whatsapp_phone}` : "No WhatsApp"}
                    {lead.cities.length ? ` · ${lead.cities.join(", ")}` : ""}
                  </p>
                  {lead.source_url ? (
                    <a href={lead.source_url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary-ink underline">
                      Where the contact was found
                    </a>
                  ) : (
                    <p className="flex items-center gap-1 text-xs text-amber-700">
                      <AlertTriangle className="size-3.5" /> No source: check this is the company&apos;s own published contact before sending.
                    </p>
                  )}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    {lead.listing_id ? (
                      <Link href={`/listings/x-${lead.listing_id}`} className="font-medium text-primary-ink underline">Published page</Link>
                    ) : (
                      <a href={previewUrl(lead.id)} target="_blank" rel="noopener noreferrer" className="text-primary-ink underline">Private preview</a>
                    )}
                    {lead.publish_consent_at && !lead.listing_id && (
                      <span className="rounded-full bg-[#008200]/10 px-2 py-0.5 font-medium text-[#046637]">Said yes to publishing ({new Date(lead.publish_consent_at).toLocaleDateString("en-GB")})</span>
                    )}
                  </p>
                  {lead.category === "transport_courier" && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                      <span className={lead.travel_listed && lead.whatsapp_phone && !optedOut ? "font-medium text-[#046637]" : "text-muted-foreground"}>
                        {lead.travel_listed && lead.whatsapp_phone && !optedOut ? "Shown on /travel" : lead.whatsapp_phone ? "Hidden from /travel" : "Not on /travel (no WhatsApp)"}
                      </span>
                      {lead.whatsapp_phone && !optedOut && (
                        <form action={toggleTravelListed.bind(null, lead.id)}>
                          <button type="submit" className="underline">{lead.travel_listed ? "Hide" : "Show"}</button>
                        </form>
                      )}
                      <span className="text-muted-foreground">· via /travel: {travelCount.get(lead.id)?.booking ?? 0} booking request(s), {travelCount.get(lead.id)?.parcel ?? 0} parcel request(s)</span>
                    </div>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    Emails sent: {lead.emails_sent}
                    {lead.last_contacted_at ? ` · last contact ${new Date(lead.last_contacted_at).toLocaleDateString("en-GB")}` : ""}
                  </p>
                  <form action={saveLeadNotes.bind(null, lead.id)} className="mt-2 flex gap-2">
                    <Input name="notes" defaultValue={lead.notes ?? ""} placeholder="Notes" className="h-8 text-xs" />
                    <Button type="submit" variant="outline" size="sm">Save</Button>
                  </form>
                </div>
                <div className="flex flex-wrap items-center gap-2 lg:max-w-sm lg:justify-end">
                  {lead.publish_consent_at && !lead.listing_id && !optedOut && (
                    <form action={publishLeadListing.bind(null, lead.id)}>
                      <Button type="submit" size="sm" disabled={!publishReady}>Publish page</Button>
                    </form>
                  )}
                  {lead.email && (
                    <form action={sendLeadEmail.bind(null, lead.id)}>
                      <Button type="submit" size="sm" className="gap-1.5" disabled={optedOut || !emailReady || emailedToday || left === 0}>
                        <Mail className="size-3.5" /> {lead.emails_sent ? "Email again" : "Send email"}
                      </Button>
                    </form>
                  )}
                  {lead.whatsapp_phone && !optedOut && (
                    <>
                      <a
                        href={whatsappUrl(lead.whatsapp_phone, pitch.whatsapp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({ variant: "outline", size: "sm", className: "gap-1.5" })}
                      >
                        <MessageCircle className="size-3.5" /> Open WhatsApp
                      </a>
                      <form action={markWhatsappSent.bind(null, lead.id)}>
                        <Button type="submit" variant="outline" size="sm">Mark WhatsApp sent</Button>
                      </form>
                    </>
                  )}
                  {(["replied", "onboarded", "opted_out"] as const)
                    .filter((s) => s !== lead.status)
                    .map((s) => (
                      <form key={s} action={setLeadStatus.bind(null, lead.id, s)}>
                        <Button type="submit" variant="ghost" size="sm">{STATUS_LABEL[s]}</Button>
                      </form>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">No leads{filter ? ` with status ${STATUS_LABEL[filter]}` : ""} yet. Add one or import a CSV below.</p>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <form action={addLead} className="flex flex-col gap-2 rounded-lg border p-4">
          <p className="font-medium">Add a lead</p>
          <Input name="name" placeholder="Company name" required />
          <Input name="email" type="email" placeholder="Published email" />
          <Input name="whatsapp" placeholder="WhatsApp, e.g. +237 6 73 00 08 00" />
          <Input name="cities" placeholder="Cities, separated by ;" />
          <Input name="source_url" type="url" placeholder="Where you found the contact (https://…)" />
          <Input name="notes" placeholder="Notes" />
          <fieldset className="flex gap-4 text-sm">
            <legend className="sr-only">Language</legend>
            <label className="flex items-center gap-1.5"><input type="radio" name="language" value="en" defaultChecked /> English</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="language" value="fr" /> French</label>
          </fieldset>
          <Button type="submit" className="self-start">Add lead</Button>
        </form>

        <form action={importLeads} className="flex flex-col gap-2 rounded-lg border p-4">
          <p className="font-medium">Import a CSV</p>
          <p className="text-xs text-muted-foreground">
            First line = column names: name, email, whatsapp (or whatsapp_phone), language (en/fr), cities (separated by ; or as {"{A,B}"}), category, country, source_url, notes. Emails already in the list are skipped.
          </p>
          <Textarea name="csv" rows={8} placeholder={"name,email,whatsapp,language,cities,source_url\nExample Express,contact@example.cm,237600000000,fr,Douala;Yaoundé,https://example.cm/contact"} className="font-mono text-xs" />
          <Button type="submit" className="self-start">Import</Button>
        </form>
      </div>
    </div>
  );
}
