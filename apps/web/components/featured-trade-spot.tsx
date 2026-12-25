import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Star } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getNumericSetting } from "@/lib/numeric-settings";
import { ListingGrid } from "@/components/listing-grid";
import { buttonVariants } from "@/components/ui/button";

const FEATURED_SHOWN = 5;
const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";

// "Uitgelicht" spot (owner, 2026-12-25) at the top of the services and miscellaneous category pages:
// the ads whose seller paid for Plus or Premium (listings.boost_rank > 0, the existing Stripe/Paystack
// tiers), shown together above the normal results and labelled as paid placement (EU UCPD Annex I 11a).
// While no one has taken it, a slim bar says the spot is free and what it costs.
export async function FeaturedTradeSpot({ categoryName, scopeIds }: { categoryName: string; scopeIds: string[] }) {
  const [t, locale, supabase] = await Promise.all([getTranslations("ListYourService"), getLocale(), createClient()]);
  const { data: rows, error } = await supabase
    .from("listings")
    .select(
      "id, title, description, price_minor, currency_code, price_type, is_reserved, condition_code, pickup_available, delivery_available, published_at, boost_rank, locations(city, country_code), profiles_public!listings_seller_id_fkey(display_name, username, account_type, verified), listing_media(storage_key, sort_order)",
    )
    .eq("status", "active")
    .gt("boost_rank", 0)
    .in("category_id", scopeIds.length ? scopeIds : [NO_MATCH_ID])
    .order("boost_rank", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(FEATURED_SHOWN);
  if (error) console.error("Featured trade spot query failed:", error);
  const listings = rows ?? [];

  if (listings.length === 0) {
    const [plus, premium] = await Promise.all([
      getNumericSetting("listing_tier_plus_price_cents"),
      getNumericSetting("listing_tier_premium_price_cents"),
    ]);
    const euro = (cents: number) => new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(cents / 100);
    return (
      <div className="mb-5 flex flex-col gap-3 rounded-xl border border-dashed border-[#e89818]/60 bg-[#e89818]/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-semibold">
            <Star className="size-4 shrink-0 text-[#e89818]" aria-hidden />
            {t("featuredEmptyTitle", { category: categoryName })}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{t("featuredEmptyText", { plus: euro(plus), premium: euro(premium) })}</p>
        </div>
        <Link href="/listings/new" className={buttonVariants({ variant: "outline", className: "shrink-0" })}>
          {t("featuredCta")}
        </Link>
      </div>
    );
  }

  const { profile } = await getCurrentUserAndProfileForRender();
  const { data: favorites } = profile
    ? await supabase.from("favorites").select("listing_id").eq("profile_id", profile.id).in("listing_id", listings.map((l) => l.id))
    : { data: [] as { listing_id: string }[] };
  return (
    <section aria-label={t("featuredTitle", { category: categoryName })} className="mb-6 rounded-xl border border-[#e89818]/40 bg-[#e89818]/5 p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Star className="size-4 shrink-0 fill-[#e89818] text-[#e89818]" aria-hidden />
          {t("featuredTitle", { category: categoryName })}
        </h2>
        <span className="text-xs text-muted-foreground">{t("featuredPaid")}</span>
      </div>
      <ListingGrid layout="roomy" listings={listings} favoritedIds={new Set((favorites ?? []).map((f) => f.listing_id))} signedIn={!!profile} />
    </section>
  );
}
