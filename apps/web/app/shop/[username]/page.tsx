import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Building2, Clock, Globe, HandCoins, MapPin, MessageCircleOff, Star, Truck, UserCheck, UserPlus, Users } from "lucide-react";
import { getSoldHereCount } from "@/lib/seller-trust";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getAccountProfile, avatarUrl, initials } from "@/lib/account-profile";
import { getReviews } from "@/lib/reviews";
import { loadStores } from "@/lib/load-stores";
import { formatPrice } from "@/lib/money";
import { followSeller, unfollowSeller } from "@/app/my-account/favorite-sellers/actions";
import { ListingGrid } from "@/components/listing-grid";
import { ReviewList } from "@/components/account/review-list";
import { StoreAddressBlock } from "@/components/business/store-address-block";
import { Button, buttonVariants } from "@/components/ui/button";

// A malformed %-sequence in the address would throw; treat it as "no such shop".
function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v).slice(0, 60);
  } catch {
    return "";
  }
}

const LISTING_SELECT = "id, title, price_minor, currency_code, price_type, is_reserved, locations(city), listing_media(storage_key, sort_order)";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const p = await getAccountProfile({ username: safeDecode(username) });
  const t = await getTranslations("Shop");
  if (!p || p.status === "deleted") return { title: "MarketitNow" };
  return { title: t("metaTitle", { name: p.businessName || p.displayName }), description: p.businessAbout?.slice(0, 160) ?? t("metaDescription", { name: p.displayName }) };
}

// A seller's public page ("My shop"): who they are, how to reach them, where their shop is, how
// they deliver, their active ads and their feedback.
export default async function ShopPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const p = await getAccountProfile({ username: safeDecode(username) });
  if (!p || p.status === "deleted") notFound();

  const { profile: viewer } = await getCurrentUserAndProfileForRender();
  const [t, locale, supabase] = await Promise.all([getTranslations("Shop"), getLocale(), createClient()]);
  const service = createServiceClient();
  const isOwner = viewer?.id === p.id;
  const isBusiness = p.accountType === "business";

  const [{ data: listings }, { data: favorites }, { data: followRow }, { count: followers }, reviews, stores, { data: delivery }, soldHere] = await Promise.all([
    supabase.from("listings").select(LISTING_SELECT).eq("seller_id", p.id).eq("status", "active").order("boost_rank", { ascending: false }).order("published_at", { ascending: false }).limit(48),
    viewer ? supabase.from("favorites").select("listing_id").eq("profile_id", viewer.id) : Promise.resolve({ data: [] as { listing_id: string }[] }),
    viewer && !isOwner
      ? supabase.from("favorite_sellers").select("seller_profile_id").eq("profile_id", viewer.id).eq("seller_profile_id", p.id).maybeSingle()
      : Promise.resolve({ data: null }),
    service.from("favorite_sellers").select("profile_id", { count: "exact", head: true }).eq("seller_profile_id", p.id),
    getReviews(p.id, "received"),
    isBusiness ? loadStores(supabase, p.id) : Promise.resolve([]),
    supabase.from("delivery_options").select("id, name, region, days_from, days_to, fee_type, fee_minor, currency_code").eq("profile_id", p.id).order("created_at"),
    getSoldHereCount(p.id),
  ]);
  const favoritedIds = new Set((favorites ?? []).map((f) => f.listing_id));
  const avg = reviews.length ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null;
  const since = new Date(p.createdAt).toLocaleDateString(locale, { month: "long", year: "numeric" });
  const place = [p.city, p.countryCode ? new Intl.DisplayNames([locale], { type: "region" }).of(p.countryCode) : null].filter(Boolean).join(", ");
  const url = avatarUrl(p.avatarPath);
  const card = "rounded-2xl bg-card p-5 shadow-sm ring-1 ring-foreground/10";
  const chip = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium";

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[19rem_1fr] lg:px-8">
      <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <div className={`${card} relative overflow-hidden text-center`}>
          <div aria-hidden className="absolute inset-x-0 top-0 h-16 bg-linear-to-r from-[#082040] via-[#046637] to-[#008848]" />
          <div className="relative mx-auto mt-4 grid size-24 place-items-center overflow-hidden rounded-full bg-[#e8eef6] text-2xl font-semibold text-[#082040] ring-4 ring-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {url ? <img src={url} alt="" className="size-full object-cover" /> : initials(p.displayName)}
          </div>
          <h1 className="mt-3 text-lg font-bold">{p.businessName || p.displayName}</h1>
          {p.businessName && <p className="text-sm text-muted-foreground">{p.displayName}</p>}
          <div className="mt-2 flex flex-wrap justify-center gap-1">
            {p.isNew ? <span className={`${chip} bg-[#e89818]/15 text-[#8a5a00]`}>{t("newHere")}</span> : <span className={`${chip} bg-muted`}>{t("memberSince", { date: since })}</span>}
            {isBusiness && (
              <span className={`${chip} bg-[#008848]/10 text-[#046637]`}>
                <Building2 className="size-3" /> {t("business")}
              </span>
            )}
          </div>
          <ul className="mt-4 flex flex-col gap-1.5 text-start text-sm text-muted-foreground">
            {place && <li className="flex items-center gap-2"><MapPin className="size-4 shrink-0" /> {place}</li>}
            {p.lastSeen && <li className="flex items-center gap-2"><Clock className="size-4 shrink-0" /> {t(`lastSeen.${p.lastSeen}`)}</li>}
            <li className="flex items-center gap-2"><Users className="size-4 shrink-0" /> {t("followers", { count: followers ?? 0 })}</li>
            <li className="flex items-center gap-2">
              <Star className="size-4 shrink-0" /> {avg ? t("rating", { avg, count: reviews.length }) : t("noFeedback")}
            </li>
            {soldHere > 0 && <li className="flex items-center gap-2"><HandCoins className="size-4 shrink-0" /> {t("soldHere", { count: soldHere })}</li>}
            {p.websiteUrl && (
              <li className="flex items-center gap-2">
                <Globe className="size-4 shrink-0" />
                <a href={p.websiteUrl} target="_blank" rel="noopener noreferrer nofollow" className="truncate text-brand-green hover:underline">{p.websiteUrl.replace(/^https?:\/\//, "")}</a>
              </li>
            )}
          </ul>
          {isOwner ? (
            <Link href="/settings" className={buttonVariants({ variant: "outline", className: "mt-4 w-full" })}>{t("editShop")}</Link>
          ) : viewer ? (
            <form action={followRow ? unfollowSeller : followSeller} className="mt-4">
              <input type="hidden" name="sellerProfileId" value={p.id} />
              <input type="hidden" name="returnTo" value={`/shop/${p.username}`} />
              <Button type="submit" variant={followRow ? "secondary" : "default"} className="w-full gap-1.5">
                {followRow ? <UserCheck className="size-4" /> : <UserPlus className="size-4" />}
                {followRow ? t("following") : t("follow")}
              </Button>
            </form>
          ) : null}
          {p.chatsDisabled && (
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <MessageCircleOff className="size-3.5" /> {t("chatsOff")}
            </p>
          )}
        </div>

        {p.businessAbout && (
          <div className={card}>
            <h2 className="mb-2 text-sm font-semibold">{t("about")}</h2>
            <p className="text-sm/6 whitespace-pre-line text-muted-foreground">{p.businessAbout}</p>
          </div>
        )}

        {(delivery ?? []).length > 0 && (
          <div className={card}>
            <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold"><Truck className="size-4" /> {t("delivery")}</h2>
            <ul className="flex flex-col gap-2.5 text-sm">
              {delivery!.map((d) => (
                <li key={d.id} className="min-w-0 wrap-anywhere">
                  <p className="font-medium">{d.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.region}
                    {d.days_from != null && ` · ${t("days", { from: d.days_from, to: d.days_to ?? d.days_from })}`}
                    {" · "}
                    {d.fee_type === "fixed" && d.fee_minor != null && d.currency_code ? formatPrice(d.fee_minor, d.currency_code, locale) : t(d.fee_type === "varies" ? "feeVaries" : "free")}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-col gap-6">
        {stores.length > 0 && <StoreAddressBlock stores={stores} now={new Date()} />}

        <section>
          <h2 className="mb-3 text-lg font-semibold">{t("ads", { count: listings?.length ?? 0 })}</h2>
          {listings?.length ? (
            <ListingGrid listings={listings} favoritedIds={favoritedIds} signedIn={!!viewer} />
          ) : (
            <p className={`${card} text-center text-sm text-muted-foreground`}>{t("noAds")}</p>
          )}
        </section>

        <section className={card}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{t("feedback")}</h2>
            {!isOwner && viewer && !p.reviewsDisabled && (
              <Link href={`/experiences/leave-review/${p.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("leaveFeedback")}</Link>
            )}
          </div>
          {reviews.length ? <ReviewList items={reviews.slice(0, 10)} replierName={p.businessName || p.displayName} /> : <p className="text-sm text-muted-foreground">{t("noFeedback")}</p>}
          {reviews.length > 10 && (
            <Link href={`/experiences/${p.id}`} className="mt-4 inline-block text-sm font-medium text-brand-green hover:underline">{t("allFeedback")}</Link>
          )}
        </section>
      </div>
    </div>
  );
}
