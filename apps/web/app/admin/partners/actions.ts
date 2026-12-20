"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { isAdminEmail } from "@/lib/admin";
import { recordAdminAction } from "@/lib/audit";
import { createServiceClient } from "@/lib/supabase/service";
import { isResendConfigured, sendEmail } from "@/lib/resend";
import { LEAD_STATUSES, OUTREACH_DAILY_LIMIT, dailyWindowStart, buildPitch, optOutUrl, parseLeadsCsv, toLeadInput, type LeadInput, type LeadStatus } from "@/lib/partner-outreach";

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

  const pitch = buildPitch(lead.name, lead.language === "fr" ? "fr" : "en", optOutUrl(lead.id), process.env.OUTREACH_COMPANY_LINE);
  const ok = await sendEmail({ from, to: lead.email, subject: pitch.subject, html: pitch.html, replyTo: process.env.OUTREACH_REPLY_TO || undefined });
  if (!ok) done(`Resend refused the email to ${lead.name}. Nothing changed.`);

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
