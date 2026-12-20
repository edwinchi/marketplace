import type { Metadata } from "next";
import Link from "next/link";
import { Eye, MapPin, CheckCircle2 } from "lucide-react";
import { createServiceClient } from "@/lib/supabase/service";
import { buildListingDraft, optOutUrl, validPreviewToken } from "@/lib/partner-outreach";
import { slugPath } from "@/lib/slug";
import { Button } from "@/components/ui/button";
import { confirmPublish } from "./actions";

// Private preview of the page MarketitNow would publish for a business it invites (owner's choice,
// 2026-12-20): reachable only with the signed link from our email/WhatsApp, not indexed, not on
// the site. The business can say yes (recorded; the admin then publishes it) or opt out. In the
// lead's own language (en/fr), like the emails.
export const metadata: Metadata = { title: "Preview | MarketitNow", robots: { index: false, follow: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PartnerPreviewPage({ searchParams }: { searchParams: Promise<{ id?: string; t?: string; done?: string }> }) {
  const { id, t, done } = await searchParams;
  const valid = !!id && UUID.test(id) && validPreviewToken(id, t);
  const supabase = createServiceClient();
  const { data: lead } = valid
    ? await supabase.from("partner_leads").select("id, name, language, cities, email, whatsapp_phone, status, publish_consent_at, listing_id").eq("id", id!).single()
    : { data: null };

  if (!lead || lead.status === "opted_out") {
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">This link doesn&apos;t work</h1>
        <p className="mt-2 text-muted-foreground" lang="fr">Ce lien ne fonctionne pas.</p>
      </div>
    );
  }

  const fr = lead.language === "fr";
  const draft = buildListingDraft(lead);
  const { data: live } = lead.listing_id ? await supabase.from("listings").select("id, title, status").eq("id", lead.listing_id).single() : { data: null };
  const consented = !!lead.publish_consent_at || done === "1";

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8" lang={fr ? "fr" : "en"} data-testid="partner-preview">
      <div className="mb-6 flex items-start gap-3 rounded-lg border border-[#e89818]/40 bg-[#e89818]/10 p-4 text-sm">
        <Eye className="mt-0.5 size-5 shrink-0 text-[#b8740a]" />
        <p>
          {live?.status === "active"
            ? fr ? "Votre page est en ligne sur MarketitNow." : "Your page is live on MarketitNow."
            : fr
              ? `Aperçu : cette page n'est pas publiée. Seules les personnes ayant ce lien peuvent la voir. MarketitNow la publiera gratuitement si ${lead.name} le souhaite.`
              : `Preview: this page is not published. Only people with this link can see it. MarketitNow will publish it for free if ${lead.name} would like that.`}
        </p>
      </div>

      <article className="rounded-xl border bg-card p-6">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{fr ? "Services › Logistique et coursiers" : "Services › Logistics & courier"}</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">{draft.title}</h1>
        <p className="mt-1 text-lg font-semibold">{fr ? "Prix sur demande" : "Price on request"}</p>
        {lead.cities.length > 0 && (
          <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin className="size-4" /> {lead.cities.join(", ")}
          </p>
        )}
        <div className="mt-4 whitespace-pre-line border-t pt-4 text-sm leading-relaxed">{draft.description}</div>
      </article>

      {live?.status === "active" ? (
        <Link href={`/listings/${slugPath(live.title, live.id)}`} className="mt-6 inline-block font-medium text-primary-ink underline">
          {fr ? "Voir votre page" : "View your page"}
        </Link>
      ) : consented ? (
        <p className="mt-6 flex items-center gap-2 rounded-lg border border-[#008200]/30 bg-[#008200]/5 p-4 text-sm text-[#046637]" data-testid="consent-recorded">
          <CheckCircle2 className="size-5 shrink-0" />
          {fr ? "Merci ! Nous publions votre page sous peu et vous prévenons par e-mail." : "Thank you! We'll publish your page shortly and let you know by email."}
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-3 rounded-lg border p-4 text-sm">
          <p>
            {fr
              ? "Si tout est correct, cliquez ci-dessous et nous publierons cette page gratuitement. Quelque chose à modifier ? Répondez simplement à notre e-mail."
              : "If everything is right, click below and we'll publish this page for free. Something to change? Just reply to our email."}
          </p>
          <form action={confirmPublish.bind(null, lead.id, t!)}>
            <Button type="submit" data-testid="confirm-publish">{fr ? "Oui, publier ma page" : "Yes, publish my page"}</Button>
          </form>
          <a href={optOutUrl(lead.id)} className="text-xs text-muted-foreground underline">
            {fr ? "Pas intéressé ? Ne plus nous contacter" : "Not interested? Don't contact me again"}
          </a>
        </div>
      )}
    </div>
  );
}
