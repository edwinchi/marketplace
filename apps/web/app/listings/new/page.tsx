import { redirect } from "next/navigation";
import { after } from "next/server";
import { recordPostAdStep } from "@/lib/post-ad-funnel";
import { getTranslations } from "next-intl/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getCategoriesAndAttributes } from "@/lib/categories";
import { getAiUsageStatus } from "@/app/listings/new/analyze-photo-action";
import { NewListingStep1 } from "@/components/listings/new-listing-step1";
import { AiFreePeriodBanner } from "@/components/ai-free-period-banner";
import { RouteMessages } from "@/components/route-messages";
import { isQuickSellKey } from "@/lib/quick-sell";

export default async function NewListingPage({ searchParams }: { searchParams: Promise<{ quick?: string }> }) {
  const { quick } = await searchParams;
  const quickKey = quick && isQuickSellKey(quick) ? quick : null;
  const { user, profile } = await getCurrentUserAndProfileForRender();
  // Signing in first keeps the chosen quick-sell category.
  if (!user) redirect(`/login?next=${encodeURIComponent(quickKey ? `/listings/new?quick=${quickKey}` : "/listings/new")}`);
  after(() => recordPostAdStep(user, profile?.id, "start"));

  const [{ categoryOptions }, aiUsage, t] = await Promise.all([getCategoriesAndAttributes(), getAiUsageStatus(), getTranslations("PostAd")]);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <h1 className="mb-6 text-center text-2xl font-semibold">{t("title")}</h1>
      <AiFreePeriodBanner variant="compact" />
      <RouteMessages namespaces={["PostAd"]}>
        <NewListingStep1
          categoryOptions={categoryOptions}
          initialUsesLeft={aiUsage.usesLeft}
          freeLimit={aiUsage.freeLimit}
          initialCategoryId={quickKey ? categoryOptions.find((c) => c.stableKey === quickKey)?.id : undefined}
        />
      </RouteMessages>
    </div>
  );
}
