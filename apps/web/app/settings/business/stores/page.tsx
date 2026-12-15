import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Store } from "lucide-react";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";
import { loadStores } from "@/lib/load-stores";
import { MAX_STORES } from "@/lib/business-stores";
import { resolveMediaUrl } from "@/lib/media";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { StoreForm } from "@/components/business/store-form";
import { buttonVariants } from "@/components/ui/button";
import { getLabels } from "@/lib/labels";

export default async function StoresSettingsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login?next=/settings/business/stores");
  const [{ status }, t, supabase] = await Promise.all([searchParams, getTranslations("Stores"), createClient()]);
  const isBusiness = profile.account_type === "business";
  const labels = await getLabels("Stores");
  const stores = isBusiness ? await loadStores(supabase, profile.id) : [];
  const photoUrls = Object.fromEntries(stores.flatMap((s) => s.photo_keys).map((k) => [k, resolveMediaUrl(k, process.env.NEXT_PUBLIC_SUPABASE_URL!)]));

  return (
    <SettingsPanel title={t("title")} icon={<Store />} status={status}>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
        {!isBusiness ? (
          <div className="rounded-2xl border border-dashed p-5 text-sm">
            <p>{t("businessOnly")}</p>
            <Link href="/settings" className={buttonVariants({ variant: "outline", size: "sm", className: "mt-3" })}>
              {t("switchToBusiness")}
            </Link>
          </div>
        ) : (
          <>
            {stores.map((st) => (
              <StoreForm key={st.id} store={st} photoUrls={photoUrls} returnTo="/settings/business/stores" labels={labels} />
            ))}
            {stores.length < MAX_STORES && (
              <details className="group rounded-2xl border" open={stores.length === 0}>
                <summary className="flex cursor-pointer list-none items-center gap-3 p-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <span className="grid size-8 place-items-center rounded-lg bg-[#008848]/10 text-lg text-[#008848]">+</span>
                  {t("addStore")}
                </summary>
                <div className="border-t p-3">
                  <StoreForm returnTo="/settings/business/stores" labels={labels} />
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </SettingsPanel>
  );
}
