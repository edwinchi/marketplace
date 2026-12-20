"use server";

import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/service";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { headers } from "next/headers";
import { validPreviewToken } from "@/lib/partner-outreach";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Yes, publish my page" on a partner preview: records the business's consent. Nothing is
// published here; the admin publishes it afterwards (app/admin/partners). Only works with the
// signed preview link, and never for a lead that opted out.
export async function confirmPublish(leadId: string, token: string) {
  if (!UUID.test(leadId) || !validPreviewToken(leadId, token)) redirect("/");
  if (!(await checkRateLimit(`partner-consent:${clientIpFromHeaders(await headers())}`, 10, 3600))) redirect(`/partners/preview?id=${leadId}&t=${token}`);
  const supabase = createServiceClient();
  const { data: lead } = await supabase.from("partner_leads").select("status, publish_consent_at, notes").eq("id", leadId).single();
  if (lead && lead.status !== "opted_out" && !lead.publish_consent_at) {
    const now = new Date().toISOString();
    await supabase
      .from("partner_leads")
      .update({
        publish_consent_at: now,
        status: lead.status === "onboarded" ? lead.status : "replied",
        notes: `${lead.notes ? `${lead.notes}\n` : ""}${now.slice(0, 10)}: said yes to publishing on the preview page.`.slice(0, 2000),
        updated_at: now,
      })
      .eq("id", leadId);
  }
  redirect(`/partners/preview?id=${leadId}&t=${token}&done=1`);
}
