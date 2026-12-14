import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { MessageCircle, Globe, Calendar, Fuel, Cog, Gauge, Tag, Phone, Eye, Heart } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { deliveryApplies, getCategoryPath, slideshowApplies } from "@/lib/categories";
import { formatPrice } from "@/lib/money";
import { getExchangeRates } from "@/lib/exchange-rates";
import { resolveMediaUrl } from "@/lib/media";
import { getCountryName } from "@/lib/countries";
import { getDisplayCurrency } from "@/lib/display-currency";
import { ListingPrice } from "@/components/listing-price";
import { canShipWithPostnl } from "@/lib/postnl";
import { getNumericSetting } from "@/lib/numeric-settings";
import { toggleListingReserved } from "@/app/listings/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BackButton } from "@/components/back-button";
import { DeleteListingButton } from "@/components/delete-listing-button";
import { MarkSoldButton } from "@/components/mark-sold-button";
import { SaveShareBar } from "@/components/listings/save-share-bar";
import { RichDescription } from "@/components/listings/rich-description";
import { ListenButton } from "@/components/listen-button";
import { PhoneRevealButton } from "@/components/listings/phone-reveal-button";
import { ListingGrid } from "@/components/listing-grid";
import { getSimilarListings } from "@/lib/similar-listings";
import { getSellerResponseBucket } from "@/lib/seller-response";
import { PhotoGallery } from "@/components/listings/photo-gallery";
import { OfferBox } from "@/components/listings/offer-box";
import { messageSellerAction } from "@/app/listings/message-seller-action";
import { followSeller, unfollowSeller } from "@/app/my-account/favorite-sellers/actions";
import { UserPlus, UserCheck, Truck } from "lucide-react";
import { idFromSlugSegments, breadcrumbSlugPath } from "@/lib/slug";
import { getSiteOrigin } from "@/lib/site-url";
import { getStripe } from "@/lib/stripe";
import { calculateBuyerFeeMinor, isDirectBuyEligible } from "@/lib/payments";
import { startOrderPayment } from "@/app/listings/payment-actions";
import { ShieldCheck, Building2, BadgeCheck } from "lucide-react";
import { getSellerTrust, isVerifiedSeller } from "@/lib/seller-trust";
import { getPriceCheck } from "@/lib/price-check";
import { getListingChips } from "@/lib/listing-chips";
import { WhatsAppButton } from "@/components/listings/whatsapp-button";
import { LISTING_TRANSLATION_TARGETS, type ListingTranslationTarget } from "@/lib/listing-translations";

// Drives the rich preview card WhatsApp/Facebook/X/iMessage/Slack generate when someone shares a
// listing link (components/listings/save-share-bar.tsx) -- those platforms scrape these tags from
// the URL itself rather than anything the share menu passes, so this is the only way to make a
// shared listing show MarketitNow' own branding (logo + site name) instead of no preview at all.
export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const id = idFromSlugSegments(slug);
  const supabase = await createClient();
  const [{ data: listing }, locale, { data: firstPhoto }] = await Promise.all([
    supabase.from("listings").select("title, description").eq("id", id).single(),
    getLocale(),
    supabase.from("listing_media").select("storage_key").eq("listing_id", id).order("sort_order").limit(1).maybeSingle(),
  ]);
  if (!listing) return {};

  const { data: translation } = LISTING_TRANSLATION_TARGETS.includes(locale as ListingTranslationTarget)
    ? await supabase.from("listing_translations").select("title, description").eq("listing_id", id).eq("language_code", locale).maybeSingle()
    : { data: null };
  const displayTitle = translation?.title ?? listing.title;
  const displayDescription = translation?.description ?? listing.description;

  const origin = await getSiteOrigin();
  const path = `/listings/${slug.join("/")}`;
  const url = `${origin}${path}`;
  // Strip this app's own inline markdown markers (##, **, *, ++, leading "- ") before truncating --
  // descriptions can contain them since components/listings/rich-description.tsx started rendering
  // them (this session), and a raw "## " or "**" leaking into a meta description/OG tag reads as
  // broken, not formatted, outside the page itself.
  const plainDescription = (displayDescription ?? "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\+\+(.+?)\+\+/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^[-*]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  const description = plainDescription ? plainDescription.slice(0, 200) : "Buy and sell from anywhere in the world.";
  // No "| MarketitNow" here -- the root layout's title.template ("%s | MarketitNow") already wraps
  // every nested route's title exactly once. Appending it again here (as this used to) doubled up
  // into "X | MarketitNow | MarketitNow" -- confirmed live on a real listing page.
  const title = displayTitle;
  const logo = { url: `${origin}/logo.png`, width: 1024, height: 438, alt: "MarketitNow" };
  // Shared links (WhatsApp, Facebook, X) show the ad's own first photo; the logo only when it has
  // none. Before 2026-12-14 every ad shared the logo, so a festival poster ad previewed as the logo.
  const shareImage = firstPhoto?.storage_key
    ? { url: resolveMediaUrl(firstPhoto.storage_key, process.env.NEXT_PUBLIC_SUPABASE_URL!), alt: title }
    : logo;

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title: `${title} | MarketitNow`, description, url, siteName: "MarketitNow", images: [shareImage], type: "website" },
    twitter: { card: "summary_large_image", title: `${title} | MarketitNow`, description, images: [shareImage.url] },
  };
}

// URL mirrors the listing's full category breadcrumb, e.g.
// /listings/home-interior/kitchen-tableware/fruit-bowl-large-<id> — only the trailing segment's
// id suffix is actually looked up (idFromSlugSegments); everything before it is decorative, so a
// stale category name or title in a shared/bookmarked link never breaks the page.
export default async function ListingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<{ order?: string; error?: string; bump?: string }>;
}) {
  const { slug } = await params;
  const { order: orderResult, error: paymentError, bump: bumpResult } = await searchParams;
  const id = idFromSlugSegments(slug);
  const supabase = await createClient();
  const { profile } = await getCurrentUserAndProfileForRender();
  const [t, locale, displayCurrency] = await Promise.all([getTranslations("Listing"), getLocale(), getDisplayCurrency()]);
  const rates = displayCurrency ? await getExchangeRates() : null;

  const { data: listing } = await supabase
    .from("listings")
    .select(
      "id, title, description, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, shipping_cost_minor, offers_allowed, status, seller_id, category_id, location_id, created_at, view_count",
    )
    .eq("id", id)
    .single();
  if (!listing) notFound();

  const isOwner = profile?.id === listing.seller_id;

  // Offers are private between buyer and seller (RLS: offer_party_read), not a publicly-visible
  // bid list — so the owner sees every offer on their listing, a signed-in buyer
  // sees only their own, and everyone else sees none. Both branches select the same columns so
  // `offers` has one consistent shape below regardless of which branch ran.
  const offersQuery = isOwner
    ? supabase
        .from("offers")
        .select("id, amount_minor, currency_code, status, created_at, profiles_public(display_name, username)")
        .eq("listing_id", id)
        .order("created_at", { ascending: false })
    : profile
      ? supabase
          .from("offers")
          .select("id, amount_minor, currency_code, status, created_at, profiles_public(display_name, username)")
          .eq("listing_id", id)
          .eq("buyer_id", profile.id)
          .order("created_at", { ascending: false })
      : Promise.resolve({
          data: [] as { id: string; amount_minor: number; currency_code: string; status: string; created_at: string; profiles_public: { display_name: string | null; username: string } }[],
        });

  // Only WHETHER the seller has a number, never the number itself -- that's fetched on click via
  // revealSellerPhone (app/listings/phone-actions.ts), signed-in and rate-limited. Started here so
  // it runs alongside the Promise.all below rather than after it.
  const sellerHasPhonePromise = createServiceClient()
    .from("profiles")
    .select("phone_number")
    .eq("id", listing.seller_id)
    .maybeSingle()
    .then(({ data }) => !!data?.phone_number);

  const [categoryPath, { data: location }, { data: seller }, { data: attributeValues }, { data: multiOptionValues }, { data: media }, { data: favoriteRow }, { count: otherListingsCount }, { count: favoriteCount }, { data: offers }, { data: followRow }, { data: sellerReviews }, { data: translation }] =
    await Promise.all([
      getCategoryPath(listing.category_id),
      listing.location_id
        ? supabase.from("locations").select("city, country_code").eq("id", listing.location_id).single()
        : Promise.resolve({ data: null }),
      supabase
        .from("profiles_public")
        .select("username, display_name, created_at, website_url, account_type, stripe_connect_charges_enabled, business_subscription_status")
        .eq("id", listing.seller_id)
        .single(),
      supabase
        .from("listing_attribute_values")
        .select(
          "value_text, value_number, value_date, value_boolean, value_option_id, attributes(stable_key, unit_code, attribute_translations(name, language_code)), attribute_options(attribute_option_translations(label, language_code))",
        )
        .eq("listing_id", id),
      // Multi_select values (e.g. car "Opties") live in a separate junction table -- one row per
      // selected option, unlike every other data type's single row in listing_attribute_values.
      supabase
        .from("listing_attribute_multi_options")
        .select(
          "attribute_id, attributes(stable_key, attribute_translations(name, language_code)), attribute_options(id, attribute_option_translations(label, language_code))",
        )
        .eq("listing_id", id),
      supabase.from("listing_media").select("storage_key").eq("listing_id", id).order("sort_order"),
      profile
        ? supabase.from("favorites").select("listing_id").eq("profile_id", profile.id).eq("listing_id", id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from("listings").select("id", { count: "exact", head: true }).eq("seller_id", listing.seller_id).eq("status", "active").neq("id", id),
      // Computed live from the favorites table rather than trusting listings.favorite_count — that
      // column has no maintaining trigger in this schema, so it would just always read 0.
      supabase.from("favorites").select("listing_id", { count: "exact", head: true }).eq("listing_id", id),
      offersQuery,
      profile && profile.id !== listing.seller_id
        ? supabase.from("favorite_sellers").select("seller_profile_id").eq("profile_id", profile.id).eq("seller_profile_id", listing.seller_id).maybeSingle()
        : Promise.resolve({ data: null }),
      supabase.from("reviews").select("rating").eq("reviewee_profile_id", listing.seller_id),
      // Only fetched for a locale we actually have a listing translation for -- this is what
      // actually delivers "for a wider audience": the translation appears automatically on the
      // listing page itself, not just as a draft the seller has to paste in somewhere.
      LISTING_TRANSLATION_TARGETS.includes(locale as ListingTranslationTarget)
        ? supabase.from("listing_translations").select("title, description").eq("listing_id", id).eq("language_code", locale).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
  const sellerHasPhone = await sellerHasPhonePromise;

  // Null (no section) unless this is a bidding listing being viewed by someone other than its seller.
  const publicBids =
    listing.price_type === "bidding" && !isOwner
      ? ((await supabase.rpc("public_bids", { p_listing_id: listing.id })).data ?? [])
      : null;

  const similarListings = await getSimilarListings(supabase, listing.id, listing.category_id);
  const { data: similarFavorites } =
    profile && similarListings.length
      ? await supabase.from("favorites").select("listing_id").eq("profile_id", profile.id).in("listing_id", similarListings.map((l) => l.id))
      : { data: [] as { listing_id: string }[] };
  const similarFavoritedIds = new Set((similarFavorites ?? []).map((f) => f.listing_id));
  // Detail chips on the similar ads' cards, as on the search pages and the homepage.
  const tDept = await getTranslations("Departments");
  const similarChips = await getListingChips(supabase, similarListings.map((l) => l.id), locale, (n) => tDept("chipBedrooms", { count: n }));
  const similarWithChips = similarListings.map((l) => ({ ...l, chips: similarChips.get(l.id) ?? [] }));

  const displayTitle = translation?.title ?? listing.title;
  const displayDescription = translation?.description ?? listing.description;

  const reviewCount = sellerReviews?.length ?? 0;
  const reviewAverage = reviewCount ? (sellerReviews!.reduce((sum, r) => sum + r.rating, 0) / reviewCount).toFixed(1) : null;

  // Best-effort view-history recording — not on the critical path (not part of the Promise.all
  // above), and never blocks the page on failure: a missed "recently viewed" row is harmless,
  // unlike a missed listing render.
  if (profile) {
    supabase
      .from("recently_viewed_listings")
      .upsert({ profile_id: profile.id, listing_id: id, viewed_at: new Date().toISOString() }, { onConflict: "profile_id,listing_id" })
      .then(({ error }) => {
        if (error) console.error("Failed to record recently-viewed listing:", error);
      });
  }

  // Real view counter (see supabase/migrations/20260101005600_listing_view_count_increment.sql) --
  // feeds Seller performance insights' "what gets more views" tip with a genuine, accumulating
  // signal instead of the dead listings.view_count column this schema shipped with. Every page
  // load counts, not just signed-in ones (anonymous browsing is the norm here), except the owner's
  // own visits -- a seller repeatedly checking their own listing shouldn't inflate its own count.
  // Service-role client: the RPC is service_role-only (20260101008900), so it can't be called
  // straight from the public API to inflate a listing's views.
  if (!isOwner) {
    createServiceClient().rpc("increment_listing_view_count", { p_listing_id: listing.id }).then(({ error }) => {
      if (error) console.error("Failed to increment listing view count:", error);
    });
  }

  const images = (media ?? []).map((m) => resolveMediaUrl(m.storage_key, process.env.NEXT_PUBLIC_SUPABASE_URL!));

  // Real quick-spec strip for automotive listings — pulled from the same attribute rows the full
  // characteristics list below already fetched (brand/production_year/mileage/fuel_type/
  // transmission), not a separate query. Renders nothing when a listing simply doesn't have these
  // (a non-car category, or a car listing missing some fields) rather than showing blank icons.
  const specByKey = new Map<string, string>();
  for (const av of attributeValues ?? []) {
    const attr = Array.isArray(av.attributes) ? av.attributes[0] : av.attributes;
    if (!attr?.stable_key) continue;
    const optionTranslations = Array.isArray(av.attribute_options) ? av.attribute_options[0] : av.attribute_options;
    const optionLabel = optionTranslations?.attribute_option_translations?.find((t: { language_code: string; label: string }) => t.language_code === "en")?.label;
    const value = optionLabel ?? av.value_text ?? av.value_number;
    if (value != null) specByKey.set(attr.stable_key, String(value));
  }
  const quickSpecs = [
    { key: "brand", icon: Tag, label: specByKey.get("brand") },
    { key: "production_year", icon: Calendar, label: specByKey.get("production_year") },
    { key: "mileage", icon: Gauge, label: specByKey.get("mileage") ? `${Number(specByKey.get("mileage")).toLocaleString()} km` : undefined },
    { key: "fuel_type", icon: Fuel, label: specByKey.get("fuel_type") },
    { key: "transmission", icon: Cog, label: specByKey.get("transmission") },
  ].filter((s): s is { key: string; icon: typeof Tag; label: string } => !!s.label);
  const showDelivery = deliveryApplies(categoryPath);
  const breadcrumbPath = [...categoryPath.map((n) => ({ id: n.id, name: n.name })), { id: listing.id, name: displayTitle }];
  const listingPath = `/listings/${breadcrumbSlugPath(categoryPath.map((n) => ({ name: n.name })), listing.title, listing.id)}`;

  const memberSince = new Date(seller?.created_at ?? listing.created_at);
  // This is an async Server Component -- it runs once per request on the server, not re-rendered
  // client-side, so Date.now() here can't produce the inconsistent-across-renders bug this lint
  // rule exists to catch.
  // eslint-disable-next-line react-hooks/purity
  const yearsOnPlatform = Math.max(0, Math.floor((Date.now() - memberSince.getTime()) / (365.25 * 24 * 60 * 60 * 1000)));
  const tenureLabel = yearsOnPlatform > 0 ? t("yearsOnPlatform", { count: yearsOnPlatform }) : t("newOnPlatform");
  const [responseBucket, trust, priceCheck] = await Promise.all([getSellerResponseBucket(listing.seller_id), getSellerTrust(listing.seller_id), getPriceCheck(listing)]);
  const lastSeenLabel = trust?.lastSeen ? t({ today: "lastSeenToday", week: "lastSeenWeek", month: "lastSeenMonth" }[trust.lastSeen]) : null;
  const verifiedBadge = isVerifiedSeller(trust) ? (
    <span
      title={trust?.emailVerified && trust.phoneVerified ? t("verifiedEmailPhone") : trust?.phoneVerified ? t("verifiedPhone") : t("verifiedEmail")}
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1a7f45]/10 px-2 py-0.5 text-[10px] font-semibold text-[#166b3a]"
    >
      <BadgeCheck className="size-3" /> {t("verifiedSeller")}
    </span>
  ) : null;
  const responseLabel = responseBucket
    ? t({ hour: "respondsWithinHour", hours: "respondsWithinHours", day: "respondsWithinDay", days: "respondsWithinDays" }[responseBucket])
    : null;
  const sellerName = seller?.display_name || seller?.username || t("aSeller");
  const sellerInitial = sellerName.charAt(0).toUpperCase();

  // Direct Buy only shows once a real Stripe account exists (getStripe() returns non-null, same
  // "no button that doesn't work" rule as everywhere else this project touches Stripe) and the
  // seller has actually finished Connect onboarding -- there's nowhere for the money to go
  // otherwise. Fee is computed here, not just left to Stripe Checkout to reveal, so the buyer sees
  // the real total before ever leaving this page. isDirectBuyEligible: active, fixed-price, real
  // price only -- see lib/payments.ts.
  const canDirectBuy = !isOwner && !!profile && !!getStripe() && !!seller?.stripe_connect_charges_enabled && isDirectBuyEligible(listing);
  const buyerFeeMinor = canDirectBuy ? await calculateBuyerFeeMinor(listing.price_minor ?? 0, listing.currency_code) : 0;
  // "Ship with PostNL" (lib/postnl.ts canShipWithPostnl): offered next to collecting in person when
  // the platform can make a label for this listing; the buyer pays the fixed PostNL rate.
  const offerPostnl = canDirectBuy && canShipWithPostnl(listing, location?.country_code?.trim());
  const postnlPriceMinor = offerPostnl ? await getNumericSetting("postnl_label_price_cents") : 0;

  // Product/Offer structured data -- the single highest-value SEO addition for a classifieds
  // listing page: it's what lets Google show price, availability and a thumbnail directly in
  // search results (a "rich result") instead of a plain blue link, and is a real quality/relevance
  // signal the ranking algorithm itself uses, not just a cosmetic snippet. availability maps from
  // this app's actual status values (agents.md's listing lifecycle) rather than assuming
  // active/sold are the only two that exist.
  const availabilityMap: Record<string, string> = {
    active: "https://schema.org/InStock",
    sold: "https://schema.org/SoldOut",
  };
  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: displayTitle,
    description: displayDescription?.slice(0, 500),
    image: images,
    category: categoryPath.map((c) => c.name).join(" > ") || undefined,
    offers: {
      "@type": "Offer",
      url: `https://marketitnow.net${listingPath}`,
      priceCurrency: listing.currency_code,
      // No amount for swap / see description / price on request -- omitted rather than a fake "0.00".
      price: listing.price_minor != null ? (listing.price_minor / 100).toFixed(2) : undefined,
      availability: availabilityMap[listing.status] ?? "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/UsedCondition",
      seller: {
        "@type": seller?.account_type === "business" ? "Organization" : "Person",
        name: sellerName,
      },
    },
  };
  // JSON.stringify never escapes "</", so a title/description containing a literal "</script>"
  // could otherwise break out of this script tag -- the standard guard for embedding user content
  // in inline JSON-LD.
  const productJsonLdString = JSON.stringify(productJsonLd).replace(/</g, "\\u003c");

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLdString }} />
      <div className="mb-3">
        <BackButton />
      </div>
      <Breadcrumbs path={breadcrumbPath} />

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Left column: photos, characteristics, description */}
        <div className="lg:col-span-2">
          {listing.status !== "active" && (
            <Badge variant="outline" className="mb-2">
              {listing.status}
            </Badge>
          )}
          <PhotoGallery
            images={images}
            title={displayTitle}
            listingId={listing.id}
            initialFavorited={!!favoriteRow}
            signedIn={!!profile}
            favoriteCount={favoriteCount ?? 0}
            slideshow={slideshowApplies(categoryPath)}
          />

          {((attributeValues && attributeValues.length > 0) || (multiOptionValues && multiOptionValues.length > 0)) && (
            <>
              <Separator className="my-6" />
              <section>
                <h2 className="mb-3 text-lg font-semibold">{t("characteristics")}</h2>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {attributeValues?.map((av, i) => {
                    const attr = Array.isArray(av.attributes) ? av.attributes[0] : av.attributes;
                    const attrTranslations = attr?.attribute_translations ?? [];
                    const translation =
                      attrTranslations.find((tr: { language_code: string; name: string }) => tr.language_code === locale) ??
                      attrTranslations.find((tr: { language_code: string; name: string }) => tr.language_code === "en");
                    const optionTranslations = Array.isArray(av.attribute_options) ? av.attribute_options[0] : av.attribute_options;
                    const optionTrList = optionTranslations?.attribute_option_translations ?? [];
                    const optionLabel = (
                      optionTrList.find((tr: { language_code: string; label: string }) => tr.language_code === locale) ??
                      optionTrList.find((tr: { language_code: string; label: string }) => tr.language_code === "en")
                    )?.label;
                    const rawValue = optionLabel ?? av.value_text ?? av.value_number ?? av.value_date ?? av.value_boolean;
                    if (!translation || rawValue == null) return null;
                    const value = typeof rawValue === "boolean" ? (rawValue ? t("yes") : t("no")) : rawValue;
                    return (
                      <div key={i} className="contents">
                        <dt className="text-muted-foreground">{translation.name}</dt>
                        <dd>
                          {value}
                          {attr?.unit_code && typeof rawValue !== "boolean" ? ` ${attr.unit_code}` : ""}
                        </dd>
                      </div>
                    );
                  })}
                  {/* Multi_select (e.g. car "Opties") -- one row per selected option, grouped by
                      attribute into a single dt/dd pair with every selected option as a chip,
                      rather than repeating the attribute name once per option. */}
                  {(() => {
                    const groups = new Map<string, { name: string; labels: string[] }>();
                    for (const mo of multiOptionValues ?? []) {
                      const attr = Array.isArray(mo.attributes) ? mo.attributes[0] : mo.attributes;
                      if (!attr?.stable_key) continue;
                      const attrTranslations = attr.attribute_translations ?? [];
                      const name =
                        (attrTranslations.find((tr: { language_code: string; name: string }) => tr.language_code === locale) ??
                          attrTranslations.find((tr: { language_code: string; name: string }) => tr.language_code === "en"))?.name ?? attr.stable_key;
                      const opt = Array.isArray(mo.attribute_options) ? mo.attribute_options[0] : mo.attribute_options;
                      const optTrList = opt?.attribute_option_translations ?? [];
                      const label = (
                        optTrList.find((tr: { language_code: string; label: string }) => tr.language_code === locale) ??
                        optTrList.find((tr: { language_code: string; label: string }) => tr.language_code === "en")
                      )?.label;
                      if (!label) continue;
                      const group = groups.get(attr.stable_key) ?? { name, labels: [] as string[] };
                      group.labels.push(label);
                      groups.set(attr.stable_key, group);
                    }
                    return Array.from(groups.entries()).map(([key, group]) => (
                      <div key={key} className="contents">
                        <dt className="text-muted-foreground">{group.name}</dt>
                        <dd className="flex flex-wrap gap-1">
                          {group.labels.map((label) => (
                            <span key={label} className="rounded-full bg-muted px-2 py-0.5 text-xs">
                              {label}
                            </span>
                          ))}
                        </dd>
                      </div>
                    ));
                  })()}
                </dl>
              </section>
            </>
          )}

          <Separator className="my-6" />
          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{t("description")}</h2>
              {/* Scoped to just this section, not the whole page (price, seller card, offer box,
                  etc.) -- someone listening to a listing wants the item description, not a
                  read-through of every UI control around it. */}
              <ListenButton selector="#listing-description" />
            </div>
            <div id="listing-description">
              <RichDescription text={displayDescription ?? ""} />
            </div>
          </section>

          {isOwner && (
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href={`/listings/edit/${listing.id}`} className={buttonVariants({ variant: "outline", className: "transition-transform duration-150 hover:-translate-y-0.5" })}>
                {t("edit")}
              </Link>
              <MarkSoldButton listingId={listing.id} status={listing.status} />
              {listing.status === "active" && (
                <form action={toggleListingReserved.bind(null, listing.id, !listing.is_reserved)}>
                  <Button type="submit" variant="outline" className="transition-transform duration-150 hover:-translate-y-0.5">
                    {listing.is_reserved ? t("unmarkReserved") : t("markReserved")}
                  </Button>
                </form>
              )}
              <DeleteListingButton listingId={listing.id} />
            </div>
          )}
        </div>

        {/* Right column: price, seller mini-card, message + offer */}
        <div className="flex flex-col gap-4">
          <SaveShareBar listingId={listing.id} title={listing.title} initialFavorited={!!favoriteRow} signedIn={!!profile} />

          <div>
            <h1 className="text-xl font-semibold">{displayTitle}</h1>
            <p className="mt-1 text-3xl font-bold">
              <ListingPrice priceType={listing.price_type} minorUnits={listing.price_minor} currency={listing.currency_code} displayCurrency={displayCurrency} rates={rates?.rates ?? null} locale={locale} />
            </p>
            {priceCheck && (
              <p
                className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  { below: "bg-[#1a7f45]/10 text-[#166b3a]", fair: "bg-[#082040]/8 text-[#082040]", above: "bg-[#e89818]/15 text-[#8a5700]" }[priceCheck.verdict]
                }`}
              >
                {t({ below: "priceBelowMarket", fair: "priceFair", above: "priceAboveMarket" }[priceCheck.verdict])}
                <span className="font-normal opacity-80">· {t("priceComparedWith", { count: priceCheck.count })}</span>
              </p>
            )}
            {listing.price_type === "bidding" && <p className="text-sm text-muted-foreground">{t("openToOffers")}</p>}
            {listing.is_reserved && (
              <p className="mt-2 rounded-md border border-[#e89818]/40 bg-[#e89818]/10 px-3 py-2 text-sm font-medium text-[#8a5700]">
                {t("reservedNotice")}
              </p>
            )}
          </div>

          {quickSpecs.length > 0 && (
            <div className="grid grid-cols-2 gap-2 rounded-xl border bg-linear-to-br from-[#082040]/3 to-[#e89818]/3 p-3 sm:grid-cols-3">
              {quickSpecs.map(({ key, icon: Icon, label }) => (
                <div key={key} className="flex items-center gap-2 text-sm">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#e89818]/10 text-primary-ink">
                    <Icon className="size-4" />
                  </span>
                  <span className="truncate font-medium">{label}</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {showDelivery && listing.pickup_available && <Badge variant="secondary">{t("pickup")}</Badge>}
            {showDelivery && listing.delivery_available && (
              <Badge variant="secondary">
                {listing.shipping_cost_minor ? t("shippingCostAmount", { amount: formatPrice(listing.shipping_cost_minor, listing.currency_code, locale) }) : t("freeShipping")}
              </Badge>
            )}
          </div>

          {orderResult === "canceled" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Payment canceled — nothing was charged.</p>
          )}
          {paymentError === "seller_not_ready" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              This seller hasn&apos;t set up payments yet — message them to arrange payment another way.
            </p>
          )}
          {paymentError === "bump_cooldown" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
              This listing was already bumped in the last 24 hours — try again later.
            </p>
          )}
          {paymentError && paymentError !== "seller_not_ready" && paymentError !== "bump_cooldown" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-destructive">Something went wrong starting that payment — try again.</p>
          )}
          {bumpResult === "success" && (
            <p className="rounded-md border border-[#008200]/30 bg-[#008200]/5 p-3 text-sm text-[#008200]">
              Bumped! This listing is back at the top of the results.
            </p>
          )}
          {bumpResult === "canceled" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Bump canceled — nothing was charged.</p>
          )}

          {canDirectBuy && (
            <Card size="sm" className="border-[#008200]/30 bg-[#008200]/5">
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#008200]" />
                  <div className="text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Direct Buy — pay securely through MarketitNow</p>
                    <p className="mt-0.5">
                      Item price {formatPrice(listing.price_minor ?? 0, listing.currency_code, locale)} + buyer protection fee{" "}
                      {formatPrice(buyerFeeMinor, listing.currency_code, locale)} = {formatPrice((listing.price_minor ?? 0) + buyerFeeMinor, listing.currency_code, locale)}{" "}
                      total. Paid securely via Stripe, which pays the seller once your payment succeeds.
                    </p>
                  </div>
                </div>
                {(!offerPostnl || listing.pickup_available) && (
                  <form action={startOrderPayment.bind(null, listing.id, "pickup")}>
                    <Button type="submit" className="w-full gap-1.5 transition-transform duration-150 hover:-translate-y-0.5">
                      <ShieldCheck className="size-4" />
                      {offerPostnl ? "Buy & collect" : "Buy now"} — {formatPrice((listing.price_minor ?? 0) + buyerFeeMinor, listing.currency_code, locale)}
                    </Button>
                  </form>
                )}
                {offerPostnl && (
                  <form action={startOrderPayment.bind(null, listing.id, "postnl")}>
                    <Button type="submit" variant={listing.pickup_available ? "outline" : "default"} className="w-full gap-1.5 transition-transform duration-150 hover:-translate-y-0.5">
                      <Truck className="size-4" />
                      Buy & ship with PostNL — {formatPrice((listing.price_minor ?? 0) + buyerFeeMinor + postnlPriceMinor, listing.currency_code, locale)}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          )}

          {!isOwner && (
            <>
              <Card size="sm" className="transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md">
                <CardContent className="flex items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground">
                    {sellerInitial}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-center gap-1.5 font-medium">
                      <span className="truncate">{sellerName}</span>
                      {verifiedBadge}
                    </p>
                    <p className="text-xs text-muted-foreground">{tenureLabel}</p>
                    {responseLabel && <p className="text-xs text-muted-foreground">{responseLabel}</p>}
                    {lastSeenLabel && <p className="text-xs text-muted-foreground">{lastSeenLabel}</p>}
                    {reviewCount > 0 && (
                      <p className="text-xs text-muted-foreground">{t("reviewSummary", { rating: reviewAverage ?? "0.0", count: reviewCount })}</p>
                    )}
                  </div>
                  {profile && (
                    <form action={followRow ? unfollowSeller : followSeller}>
                      <input type="hidden" name="sellerProfileId" value={listing.seller_id} />
                      <input type="hidden" name="returnTo" value={listingPath} />
                      <Button type="submit" variant={followRow ? "secondary" : "outline"} size="sm" className="gap-1.5 transition-transform duration-150 hover:-translate-y-0.5">
                        {followRow ? <UserCheck className="size-3.5" /> : <UserPlus className="size-3.5" />}
                        {followRow ? t("following") : t("follow")}
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>

              {/* Stacked full-width: Website (if set),
                  Show number (if set), then Message — always last so there's always at least one
                  way to reach the seller. */}
              <div className="flex flex-col gap-2">
                {seller?.website_url && (
                  <a
                    href={seller.website_url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className={buttonVariants({ className: "w-full gap-1.5 transition-transform duration-150 hover:-translate-y-0.5" })}
                  >
                    <Globe className="size-4" />
                    {t("website")}
                  </a>
                )}
                {sellerHasPhone && (profile ? (
                  <PhoneRevealButton listingId={listing.id} />
                ) : (
                  <a href="/login" className={buttonVariants({ variant: "outline", className: "w-full gap-1.5 transition-transform duration-150 hover:-translate-y-0.5" })}>
                    <Phone className="size-4" />
                    {t("signInToViewNumber")}
                  </a>
                ))}
                {trust?.whatsapp && (profile ? (
                  <WhatsAppButton listingId={listing.id} title={displayTitle} />
                ) : (
                  <a href="/login" className={buttonVariants({ variant: "outline", className: "w-full gap-1.5 transition-transform duration-150 hover:-translate-y-0.5" })}>
                    <MessageCircle className="size-4" />
                    {t("signInForWhatsapp")}
                  </a>
                ))}
                {profile ? (
                  <form action={messageSellerAction.bind(null, listing.id)}>
                    <Button
                      type="submit"
                      variant={seller?.website_url || sellerHasPhone ? "outline" : "default"}
                      className="w-full gap-1.5 transition-transform duration-150 hover:-translate-y-0.5"
                    >
                      <MessageCircle className="size-4" />
                      {seller?.website_url || sellerHasPhone ? t("message") : t("messageSeller")}
                    </Button>
                  </form>
                ) : (
                  <a
                    href="/login"
                    className={buttonVariants({
                      variant: seller?.website_url || sellerHasPhone ? "outline" : "default",
                      className: "w-full gap-1.5 transition-transform duration-150 hover:-translate-y-0.5",
                    })}
                  >
                    <MessageCircle className="size-4" />
                    {t("signInToMessage")}
                  </a>
                )}
              </div>

              {listing.offers_allowed && !listing.is_reserved && (
                <OfferBox listingId={listing.id} currencyCode={listing.currency_code} signedIn={!!profile} />
              )}

              <Card size="sm">
                <CardContent>
                  <h2 className="mb-2 text-center text-sm font-semibold">{t("safetyTipsTitle")}</h2>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                    <li>{t("safetyTip1")}</li>
                    <li>{t("safetyTip2")}</li>
                    <li>{t("safetyTip3")}</li>
                    <li>{t("safetyTip4")}</li>
                    <li>{t("safetyTip5")}</li>
                  </ul>
                </CardContent>
              </Card>

              <Link href="/listings/new" className={buttonVariants({ variant: "outline", className: "w-full" })}>
                {t("postAdLikeThis")}
              </Link>
            </>
          )}

          {/* Public bid list ("Biedingen") -- only on listings whose seller chose bidding, first names
              and amounts only (public_bids(), 20260101009300). The owner's own panel below keeps the
              full private view. */}
          {publicBids && (
            <div>
              <h2 className="mb-2 text-sm font-semibold">{t("bidsTitle")}</h2>
              {publicBids.length > 0 ? (
                <ul className="flex flex-col gap-1.5">
                  {publicBids.map((b, i) => (
                    <li key={`${b.created_at}-${i}`} className="flex items-center justify-between rounded-md border p-2 text-sm">
                      <span>
                        {b.bidder_name}
                        <span className="ml-2 text-xs text-muted-foreground">
                          {new Date(b.created_at).toLocaleDateString(locale, { day: "numeric", month: "short" })}
                        </span>
                      </span>
                      <span className="font-medium">{formatPrice(b.amount_minor, b.currency_code)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t("noBidsYet")}</p>
              )}
            </div>
          )}

          {offers && offers.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-semibold">{isOwner ? t("offersCount", { count: offers.length }) : t("yourOffers")}</h2>
              <ul className="flex flex-col gap-2">
                {offers.map((o) => {
                  const buyer = Array.isArray(o.profiles_public) ? o.profiles_public[0] : o.profiles_public;
                  return (
                    <li key={o.id} className="flex items-center justify-between rounded-md border p-2 text-sm transition-colors hover:bg-brand-green/10">
                      <span className={isOwner ? "" : "text-muted-foreground capitalize"}>
                        {isOwner ? buyer?.display_name || buyer?.username || t("aBuyer") : o.status}
                      </span>
                      <span className="font-medium">{formatPrice(o.amount_minor, o.currency_code)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Seller trust info + location, full width below the two-column layout */}
      <Separator className="my-8" />
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        {!isOwner && (
          <Card className="transition-shadow duration-200 hover:shadow-md">
            <CardContent className="flex flex-col gap-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-lg font-semibold text-muted-foreground">
                    {sellerInitial}
                  </div>
                  <div>
                    <p className="flex items-center gap-1.5 font-medium">
                      {sellerName}
                      {seller?.business_subscription_status === "active" && (
                        <span className="flex items-center gap-1 rounded-full bg-[#008848]/10 px-2 py-0.5 text-[10px] font-semibold text-[#046637]">
                          <Building2 className="size-3" /> Business
                        </span>
                      )}
                      {verifiedBadge}
                    </p>
                    <p className="text-xs text-muted-foreground">{tenureLabel}</p>
                    {responseLabel && <p className="text-xs text-muted-foreground">{responseLabel}</p>}
                    {lastSeenLabel && <p className="text-xs text-muted-foreground">{lastSeenLabel}</p>}
                  </div>
                </div>
                {profile && (
                  <form action={followRow ? unfollowSeller : followSeller}>
                    <input type="hidden" name="sellerProfileId" value={listing.seller_id} />
                    <input type="hidden" name="returnTo" value={listingPath} />
                    <Button type="submit" variant={followRow ? "secondary" : "outline"} size="sm" className="gap-1.5 transition-transform duration-150 hover:-translate-y-0.5">
                      {followRow ? <UserCheck className="size-3.5" /> : <UserPlus className="size-3.5" />}
                      {followRow ? t("following") : t("follow")}
                    </Button>
                  </form>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-3">
                <div>
                  <p className="text-sm font-medium">{t("moreFromSeller")}</p>
                  <p className="text-sm text-muted-foreground">{t("otherActiveListings", { count: otherListingsCount ?? 0 })}</p>
                </div>
                <div>
                  <p className="text-sm font-medium">{t("reviews")}</p>
                  <p className="text-sm text-muted-foreground">
                    {reviewCount ? t("reviewSummary", { rating: reviewAverage ?? "0.0", count: reviewCount }) : t("noReviewsYet")}{" "}
                    <Link href={`/experiences/${listing.seller_id}`} className="underline transition-colors hover:text-foreground">
                      {reviewCount ? t("seeAll") : t("beTheFirstReview")}
                    </Link>
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium">{t("identityVerification")}</p>
                  <p className="text-sm text-muted-foreground">{t("comingSoon")}</p>
                </div>
              </div>

              <p className="border-t pt-4 text-xs text-muted-foreground">
                {seller?.account_type === "business" ? t("businessSellerNotice") : t("privateSellerNotice")}{" "}
                <Link href="/safety" className="underline transition-colors hover:text-foreground">
                  {t("learnMore")}
                </Link>
                .
              </p>
            </CardContent>
          </Card>
        )}

        {location && (
          <div>
            <h2 className="mb-2 text-sm font-semibold">
              {location.city}, {getCountryName(location.country_code)}
            </h2>
            <iframe
              title="Listing location"
              src={`https://www.google.com/maps?q=${encodeURIComponent(`${location.city}, ${getCountryName(location.country_code)}`)}&output=embed`}
              className="aspect-video w-full rounded-lg border"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        )}

        {/* view_count is a genuine, live-incremented counter (see increment_listing_view_count,
            called further up this file) -- shown to everyone, not just the owner. favoriteCount
            is already computed live from the favorites
            table above for the photo-gallery badge; reused here as an always-visible stat instead
            of only appearing once >0. */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-4 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1">
              <Eye className="size-3.5" />
              {t("viewCount", { count: listing.view_count ?? 0 })}
            </span>
            <span className="flex items-center gap-1">
              <Heart className="size-3.5" />
              {t("saveCount", { count: favoriteCount ?? 0 })}
            </span>
            <span className="flex items-center gap-1">
              <Calendar className="size-3.5" />
              {t("listedSince", { date: new Date(listing.created_at).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) })}
            </span>
          </div>
          {/* No dedicated short ad-code column exists -- this is the listing's own real id,
              uppercased and truncated to a short reference length, not a fabricated
              number. Still uniquely identifies the listing for a report/support conversation. */}
          <span>{t("adReferenceNumber", { number: listing.id.slice(0, 8).toUpperCase() })}</span>
        </div>
      </div>

      {similarListings.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-semibold">{t("similarListings")}</h2>
          <ListingGrid listings={similarWithChips} favoritedIds={similarFavoritedIds} signedIn={!!profile} />
        </section>
      )}
    </div>
  );
}
