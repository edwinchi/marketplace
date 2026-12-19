import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { SettingsNav } from "@/components/settings/settings-nav";
import { getLabels } from "@/lib/labels";
import { isPartnerSeller } from "@/lib/partner-sellers";

export async function generateMetadata() {
  const t = await getTranslations("Settings.nav");
  return { title: `${t("title")} — MarketitNow` };
}

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login?next=/settings");
  const labels = await getLabels("Settings", "nav");
  const partner = isPartnerSeller(profile.username);

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-8 sm:px-6 md:grid-cols-[17rem_1fr] lg:px-8">
      {/* Phones: the menu folds away so the form is the first thing on screen. */}
      <details className="group md:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-2xl bg-card px-4 py-3 text-sm font-semibold shadow-sm ring-1 ring-foreground/10 [&::-webkit-details-marker]:hidden">
          {labels.title}
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2">
          <SettingsNav labels={labels} partner={partner} />
        </div>
      </details>
      <aside className="hidden md:sticky md:top-24 md:block md:self-start">
        <SettingsNav labels={labels} partner={partner} />
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
