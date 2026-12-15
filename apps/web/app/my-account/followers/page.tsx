import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Users, UserCheck } from "lucide-react";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { daysAgoIso } from "@/lib/account-profile";

// Following a seller has always been private on MarketitNow (favorite_sellers is owner-only), so
// sellers see how many people follow them, not who.
export default async function FollowersPage() {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login");
  const t = await getTranslations("Followers");
  const supabase = createServiceClient();
  const monthAgo = daysAgoIso(30);
  const [{ count: followers }, { count: recent }, { count: following }] = await Promise.all([
    supabase.from("favorite_sellers").select("profile_id", { count: "exact", head: true }).eq("seller_profile_id", profile.id),
    supabase.from("favorite_sellers").select("profile_id", { count: "exact", head: true }).eq("seller_profile_id", profile.id).gte("created_at", monthAgo),
    supabase.from("favorite_sellers").select("seller_profile_id", { count: "exact", head: true }).eq("profile_id", profile.id),
  ]);

  const tile = "rounded-2xl bg-card p-5 shadow-sm ring-1 ring-foreground/10";
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className={tile}>
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Users className="size-4 text-brand-green" /> {t("followers")}</p>
          <p className="mt-2 text-4xl font-bold tabular-nums">{followers ?? 0}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t("recent", { count: recent ?? 0 })}</p>
        </div>
        <Link href="/my-account/favorite-sellers" className={`${tile} transition-shadow hover:shadow-md`}>
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><UserCheck className="size-4 text-brand-green" /> {t("following")}</p>
          <p className="mt-2 text-4xl font-bold tabular-nums">{following ?? 0}</p>
          <p className="mt-1 text-xs font-medium text-brand-green">{t("seeFollowing")}</p>
        </Link>
      </div>
      <p className="text-sm text-muted-foreground">{t("privacy")}</p>
      <p className="text-sm text-muted-foreground">{t("howToGrow")}</p>
    </div>
  );
}
