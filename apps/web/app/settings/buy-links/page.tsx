import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";
import { cleanBuyUrl, isPartnerSeller } from "@/lib/partner-sellers";
import { getLabels } from "@/lib/labels";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { BuyLinksEditor } from "@/components/settings/buy-links-editor";
import { saveBuyLinks } from "./actions";

// Partner sellers only (e.g. MarketitNow Books): change the "Buy it at …" link on many ads at once.
export default async function BuyLinksPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login?next=/settings/buy-links");
  if (!isPartnerSeller(profile.username)) redirect("/settings");

  const [{ status }, t, labels] = await Promise.all([searchParams, getTranslations("Settings.buyLinks"), getLabels("Settings", "buyLinks")]);

  const { data } = await (await createClient())
    .from("listings")
    .select("id, title, status, metadata")
    .eq("seller_id", profile.id)
    .is("deleted_at", null)
    .order("title")
    .limit(2000);

  const ads = (data ?? []).map((l) => ({
    id: l.id,
    title: l.title,
    url: cleanBuyUrl(l.metadata && typeof l.metadata === "object" ? (l.metadata as Record<string, unknown>).buy_url : null) ?? "",
  }));

  return (
    <SettingsPanel title={t("title")} status={status}>
      <BuyLinksEditor ads={ads} labels={labels} action={saveBuyLinks} />
    </SettingsPanel>
  );
}
