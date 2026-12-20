import type { Metadata } from "next";
import { createServiceClient } from "@/lib/supabase/service";
import { validOptOutToken } from "@/lib/partner-outreach";

// The opt-out link in every partner outreach email (lib/partner-outreach.ts). Signed per lead, so
// nobody can opt out someone else. Opening it is enough: a link checker that opens it too only
// means we stop writing, which is the safe side. In English and French, like the emails.
export const metadata: Metadata = { title: "Unsubscribe | MarketitNow", robots: { index: false } };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PartnerOptOutPage({ searchParams }: { searchParams: Promise<{ id?: string; t?: string }> }) {
  const { id, t } = await searchParams;
  let ok = false;
  if (id && UUID.test(id) && validOptOutToken(id, t)) {
    const now = new Date().toISOString();
    const { error } = await createServiceClient()
      .from("partner_leads")
      .update({ status: "opted_out", opted_out_at: now, updated_at: now })
      .eq("id", id);
    ok = !error;
  }
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-16 text-center" data-testid="opt-out">
      {ok ? (
        <>
          <h1 className="text-2xl font-semibold">You&apos;re unsubscribed</h1>
          <p className="mt-2 text-muted-foreground">MarketitNow won&apos;t contact you again about listing your services.</p>
          <h2 className="mt-8 text-xl font-semibold" lang="fr">Vous êtes désinscrit</h2>
          <p className="mt-2 text-muted-foreground" lang="fr">MarketitNow ne vous contactera plus au sujet de la publication de vos services.</p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold">This link doesn&apos;t work</h1>
          <p className="mt-2 text-muted-foreground">Reply to our email with &quot;unsubscribe&quot; and we&apos;ll remove you by hand.</p>
          <p className="mt-6 text-muted-foreground" lang="fr">Ce lien ne fonctionne pas. Répondez à notre e-mail avec « désinscription » et nous vous retirerons nous-mêmes.</p>
        </>
      )}
    </div>
  );
}
