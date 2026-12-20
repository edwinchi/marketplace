"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { isAdminEmail } from "@/lib/admin";
import { recordAdminAction } from "@/lib/audit";
import { createServiceClient } from "@/lib/supabase/service";
import { OUTREACH_DOMAIN, createResendDomain, findResendDomain, isResendConfigured, sendEmailWithReason, verifyResendDomain } from "@/lib/resend";
import { LEAD_STATUSES, OUTREACH_DAILY_LIMIT, dailyWindowStart, buildListingDraft, buildPitch, optOutUrl, parseLeadsCsv, previewUrl, toLeadInput, type LeadInput, type LeadStatus } from "@/lib/partner-outreach";
import { getCurrencyForCountry } from "@/lib/countries";
import { geocodeLocation } from "@/lib/geocode";

// Outreach & partner CRM actions (lib/partner-outreach.ts). Admin only; partner_leads is
// service-role only (supabase/migrations/20260101012100_partner_leads.sql).

const PAGE = "/admin/partners";

async function requireAdmin() {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !isAdminEmail(user.email)) redirect("/admin");
  return profile?.id ?? null;
}

function done(msg: string): never {
  revalidatePath(PAGE);
  redirect(`${PAGE}?msg=${encodeURIComponent(msg)}`);
}

// Leads whose email is already in the table are skipped, so nobody is messaged twice.
async function insertLeads(leads: LeadInput[]) {
  const supabase = createServiceClient();
  const emails = leads.map((l) => l.email).filter((e): e is string => !!e);
  const existing = new Set<string>();
  for (let i = 0; i < emails.length; i += 200) {
    const { data } = await supabase.from("partner_leads").select("email").in("email", emails.slice(i, i + 200));
    (data ?? []).forEach((r) => r.email && existing.add(r.email.toLowerCase()));
  }
  const seen = new Set<string>();
  const fresh = leads.filter((l) => {
    if (!l.email) return true;
    if (existing.has(l.email) || seen.has(l.email)) return false;
    seen.add(l.email);
    return true;
  });
  if (!fresh.length) return { added: 0, duplicates: leads.length };
  const { error } = await supabase.from("partner_leads").insert(fresh);
  if (error) return { added: 0, duplicates: leads.length - fresh.length, error: error.message };
  return { added: fresh.length, duplicates: leads.length - fresh.length };
}

export async function addLead(formData: FormData) {
  await requireAdmin();
  const lead = toLeadInput(Object.fromEntries([...formData.entries()].map(([k, v]) => [k, String(v)])));
  if (!lead) done("A name is needed.");
  if (!lead.email && !lead.whatsapp_phone) done("Add a valid email or WhatsApp number.");
  const r = await insertLeads([lead]);
  if (r.error) done(`Not saved: ${r.error}`);
  done(r.added ? `Added ${lead.name}.` : `${lead.email} is already in the list.`);
}

export async function importLeads(formData: FormData) {
  await requireAdmin();
  const { leads, skipped } = parseLeadsCsv(String(formData.get("csv") ?? ""));
  if (!leads.length) done(`Nothing to import${skipped ? ` (${skipped} rows had no name, email or WhatsApp)` : ""}. The first line must be the column names.`);
  const r = await insertLeads(leads);
  if (r.error) done(`Import failed: ${r.error}`);
  done(`Imported ${r.added}. Already in the list: ${r.duplicates}. Skipped (no name, email or WhatsApp): ${skipped}.`);
}

export async function sendLeadEmail(leadId: string) {
  const adminId = await requireAdmin();
  const from = process.env.OUTREACH_FROM_EMAIL;
  if (!isResendConfigured() || !from) done("Email isn't set up: add OUTREACH_FROM_EMAIL (a sender on a domain verified in Resend) in Vercel.");

  const supabase = createServiceClient();
  const { data: lead } = await supabase.from("partner_leads").select("*").eq("id", leadId).single();
  if (!lead) done("Lead not found.");
  if (lead.status === "opted_out") done(`${lead.name} has opted out. Nothing was sent.`);
  if (!lead.email) done(`${lead.name} has no email address.`);

  const since = dailyWindowStart();
  const { count } = await supabase.from("partner_leads").select("id", { count: "exact", head: true }).gte("last_emailed_at", since);
  if ((count ?? 0) >= OUTREACH_DAILY_LIMIT) done(`Daily limit reached (${OUTREACH_DAILY_LIMIT} emails in 24 hours). Try again tomorrow.`);
  if (lead.last_emailed_at && lead.last_emailed_at > since) done(`${lead.name} was already emailed in the last 24 hours.`);

  const pitch = buildPitch(lead.name, lead.language === "fr" ? "fr" : "en", optOutUrl(lead.id), process.env.OUTREACH_COMPANY_LINE, lead.listing_id ? null : previewUrl(lead.id));
  const sent = await sendEmailWithReason({ from, to: lead.email, subject: pitch.subject, html: pitch.html, replyTo: process.env.OUTREACH_REPLY_TO || undefined });
  if (!sent.ok) done(`Resend refused the email to ${lead.name}: ${sent.error ?? "unknown reason"}. Nothing changed.`);

  const now = new Date().toISOString();
  await supabase
    .from("partner_leads")
    .update({ status: lead.status === "new" ? "emailed" : lead.status, emails_sent: lead.emails_sent + 1, last_emailed_at: now, last_contacted_at: now, updated_at: now })
    .eq("id", lead.id);
  await recordAdminAction({ actorProfileId: adminId, action: "partner_lead.email", entityType: "partner_lead", entityId: lead.id, next: { to: lead.email, language: lead.language } });
  done(`Email sent to ${lead.name}.`);
}

export async function markWhatsappSent(leadId: string) {
  await requireAdmin();
  const supabase = createServiceClient();
  const { data: lead } = await supabase.from("partner_leads").select("status, name").eq("id", leadId).single();
  if (!lead) done("Lead not found.");
  if (lead.status === "opted_out") done(`${lead.name} has opted out.`);
  const now = new Date().toISOString();
  await supabase
    .from("partner_leads")
    .update({ status: lead.status === "new" || lead.status === "emailed" ? "whatsapp_sent" : lead.status, last_contacted_at: now, updated_at: now })
    .eq("id", leadId);
  done(`Marked: WhatsApp sent to ${lead.name}.`);
}

export async function setLeadStatus(leadId: string, status: string) {
  const adminId = await requireAdmin();
  if (!LEAD_STATUSES.includes(status as LeadStatus)) done("Unknown status.");
  const now = new Date().toISOString();
  const supabase = createServiceClient();
  await supabase
    .from("partner_leads")
    .update({ status, updated_at: now, ...(status === "opted_out" ? { opted_out_at: now } : {}) })
    .eq("id", leadId);
  await recordAdminAction({ actorProfileId: adminId, action: "partner_lead.status", entityType: "partner_lead", entityId: leadId, next: { status } });
  done(`Status changed to ${status.replace("_", " ")}.`);
}

export async function saveLeadNotes(leadId: string, formData: FormData) {
  await requireAdmin();
  await createServiceClient()
    .from("partner_leads")
    .update({ notes: String(formData.get("notes") ?? "").slice(0, 2000) || null, updated_at: new Date().toISOString() })
    .eq("id", leadId);
  done("Notes saved.");
}

// Publishes the page a business said yes to on its preview (publish_consent_at). Never without
// that consent. Posted from the MarketitNow account in PARTNER_LISTINGS_PROFILE_ID, in Services >
// Logistics & courier, price on request, with exactly the text the business saw in the preview.
export async function publishLeadListing(leadId: string) {
  const adminId = await requireAdmin();
  const sellerId = process.env.PARTNER_LISTINGS_PROFILE_ID;
  if (!sellerId) done("Publishing is off: set PARTNER_LISTINGS_PROFILE_ID (the MarketitNow account that posts partner pages) in Vercel.");

  const supabase = createServiceClient();
  const { data: lead } = await supabase.from("partner_leads").select("*").eq("id", leadId).single();
  if (!lead) done("Lead not found.");
  if (lead.status === "opted_out") done(`${lead.name} has opted out. Nothing was published.`);
  if (!lead.publish_consent_at) done(`${lead.name} hasn't said yes on their preview yet. Nothing was published.`);
  if (lead.listing_id) done(`${lead.name} is already published.`);

  const { data: category } = await supabase.from("categories").select("id").eq("stable_key", "services-trades-logistics-courier").single();
  if (!category) done("The Logistics & courier category wasn't found.");

  const city = lead.cities[0] ?? null;
  const { data: location, error: locError } = await supabase.from("locations").insert({ city, country_code: lead.country }).select("id").single();
  if (locError || !location) done(`Location not saved: ${locError?.message ?? "unknown"}`);
  const point = city ? await geocodeLocation({ city, postalCode: null, countryCode: lead.country }) : null;
  if (point) await supabase.from("locations").update({ latitude: point.lat, longitude: point.lng }).eq("id", location.id);

  const draft = buildListingDraft(lead);
  const now = new Date();
  const { data: listing, error } = await supabase
    .from("listings")
    .insert({
      seller_id: sellerId,
      category_id: category.id,
      location_id: location.id,
      source_language: lead.language === "fr" ? "fr" : "en",
      title: draft.title,
      description: draft.description,
      price_type: "on_request",
      price_minor: null,
      currency_code: getCurrencyForCountry(lead.country),
      status: "active",
      moderation_status: "clear",
      published_at: now.toISOString(),
      expires_at: new Date(now.getTime() + 365 * 24 * 3600 * 1000).toISOString(),
      metadata: { partner_lead_id: lead.id },
    })
    .select("id")
    .single();
  if (error || !listing) {
    await supabase.from("locations").delete().eq("id", location.id);
    done(`Not published: ${error?.message ?? "unknown error"}`);
  }
  await supabase.from("partner_leads").update({ listing_id: listing.id, status: "onboarded", updated_at: now.toISOString() }).eq("id", lead.id);
  await recordAdminAction({ actorProfileId: adminId, action: "partner_lead.publish", entityType: "partner_lead", entityId: lead.id, next: { listing_id: listing.id } });
  done(`Published ${lead.name}'s page. Let them know it's live.`);
}

// Registers the outreach sending domain in Resend with the live key and keeps the DNS records it
// returns in the audit log (entity "email_domain"), so they can be added to marketitnow.net's DNS.
export async function setupSendingDomain() {
  const adminId = await requireAdmin();
  const { domain, error } = await createResendDomain();
  if (error || !domain) done(`Resend: ${error ?? "no domain returned"}`);
  const records = (domain.records ?? []).map((r) => ({ type: r.type, name: r.name, value: r.value, priority: r.priority ?? null, status: r.status ?? null }));
  await recordAdminAction({ actorProfileId: adminId, action: "email_domain.setup", entityType: "email_domain", next: { domain: domain.name, id: domain.id, status: domain.status, records } });
  done(`${OUTREACH_DOMAIN} is registered in Resend (status: ${domain.status}). Its DNS records are saved; once they're added to marketitnow.net's DNS, click Verify.`);
}

export async function verifySendingDomain() {
  const adminId = await requireAdmin();
  const { domain, error } = await findResendDomain();
  if (error || !domain) done(`Resend: ${error ?? `${OUTREACH_DOMAIN} isn't registered yet`}`);
  const v = await verifyResendDomain(domain.id);
  if (v.error) done(`Resend: ${v.error}`);
  const after = await findResendDomain();
  await recordAdminAction({ actorProfileId: adminId, action: "email_domain.verify", entityType: "email_domain", next: { domain: OUTREACH_DOMAIN, status: after.domain?.status ?? null } });
  done(`Verification requested. Status now: ${after.domain?.status ?? "unknown"} (it can take a few minutes; refresh to see).`);
}

// Shows or hides a transport company on the public /travel page.
export async function toggleTravelListed(leadId: string) {
  const adminId = await requireAdmin();
  const supabase = createServiceClient();
  const { data: lead } = await supabase.from("partner_leads").select("name, travel_listed").eq("id", leadId).single();
  if (!lead) done("Lead not found.");
  await supabase.from("partner_leads").update({ travel_listed: !lead.travel_listed, updated_at: new Date().toISOString() }).eq("id", leadId);
  await recordAdminAction({ actorProfileId: adminId, action: "partner_lead.travel", entityType: "partner_lead", entityId: leadId, next: { travel_listed: !lead.travel_listed } });
  revalidatePath("/travel");
  done(`${lead.name} is now ${lead.travel_listed ? "hidden from" : "shown on"} /travel.`);
}
