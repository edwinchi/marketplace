import { avatarUrl } from "@/lib/account-profile";
import { loadStores } from "@/lib/load-stores";
import { headers } from "next/headers";
import { recordListingEvent, viewerKey } from "@/lib/listing-events";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { translateListingInto } from "@/lib/listing-auto-translate";
import { keepsOriginalTitle, listingBuyUrl } from "@/lib/partner-sellers";
import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { MessageCircle, Globe, Calendar, Fuel, Cog, Gauge, Tag, Phone, Eye, Heart, MapPin, HandCoins, Languages, ExternalLink } from "lucide-react";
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
import { Breadcrumbs } from "@/components/breadcrumbs";
import { BackButton } from "@/components/back-button";
import { DeleteListingButton } from "@/components/delete-listing-button";
import { MarkSoldButton } from "@/components/mark-sold-button";
import { markSoldLabels } from "@/lib/mark-sold-labels";
import { SaveShareBar } from "@/components/listings/save-share-bar";
import { RichDescription } from "@/components/listings/rich-description";
import { ListenButton } from "@/components/listen-button";
import { PhoneRevealButton } from "@/components/listings/phone-reveal-button";
import { ListingGrid } from "@/components/listing-grid";
import { getSimilarListings } from "@/lib/similar-listings";
import { getSellerResponseBucket } from "@/lib/seller-response";
import { PhotoGallery } from "@/components/listings/photo-gallery";
import { OfferBox } from "@/components/listings/offer-box";
import { respondToOffer } from "@/app/listings/offer-actions";
import { messageSellerAction } from "@/app/listings/message-seller-action";
import { followSeller, unfollowSeller } from "@/app/my-account/favorite-sellers/actions";
import { UserPlus, UserCheck, Truck } from "lucide-react";
import { idFromSlugSegments, breadcrumbSlugPath } from "@/lib/slug";
import { getSiteOrigin } from "@/lib/site-url";
import { getStripe } from "@/lib/stripe";
import { calculateBuyerFeeMinor, isDirectBuyEligible } from "@/lib/payments";
import { startOrderPayment } from "@/app/listings/payment-actions";
import { ShieldCheck, Building2, BadgeCheck, ShieldAlert } from "lucide-react";
import { isPhoneVerificationConfigured } from "@/lib/sms-verify";
import { getSellerTrust, isVerifiedSeller, getSoldHereCount } from "@/lib/seller-trust";
import { getPriceCheck } from "@/lib/price-check";
import { getListingChips } from "@/lib/listing-chips";
import { WhatsAppButton } from "@/components/listings/whatsapp-button";
import { RequestCallbackButton } from "@/components/listings/request-callback-button";
import { StoreAddressBlock } from "@/components/business/store-address-block";
import { OUTLINE_GREEN } from "@/lib/outline-green";
import { signInHref } from "@/lib/auth-intent";
import type { BusinessStore } from "@/lib/business-stores";

// Drives the rich preview card WhatsApp/Facebook/X/iMessage/Slack generate when someone shares a
// listing link (components/listings/save-share-bar.tsx) -- those platforms scrape these tags from
// the URL itself rather than anything the share menu passes, so this is the only way to make a
// shared listing show MarketitNow' own branding (logo + site name) instead of no preview at all.
export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const id = idFromSlugSegments(slug);
  const supabase = await createClient();
  const [{ data: listing }, locale, { data: firstPhoto }] = await Promise.all([
    supabase.from("listings").select("title, description, source_language, seller_id").eq("id", id).single(),
    getLocale(),
    supabase.from("listing_media").select("storage_key").eq("listing_id", id).order("sort_order").limit(1).maybeSingle(),
  ]);
  if (!listing) return {};

  // Any saved translation for the visitor's language: fr and nl are made for every ad, the others
  // when someone listens in that language (app/listings/listen-action.ts).
  const [{ data: translation }, { data: seller }] = await Promise.all([
    locale === listing.source_language
      ? Promise.resolve({ data: null })
      : supabase.from("listing_translations").select("title, description").eq("listing_id", id).eq("language_code", locale).maybeSingle(),
    supabase.from("profiles_public").select("username").eq("id", listing.seller_id).maybeSingle(),
  ]);
  // Partner sellers' ads (lib/partner-sellers.ts) keep the posted title in every language.
  const displayTitle = keepsOriginalTitle(seller?.username) ? listing.title : (translation?.title ?? listing.title);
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
  searchParams: Promise<{ order?: string; error?: string; bump?: string; paid?: string; original?: string }>;
}) {
  const { slug } = await params;
  const { order: orderResult, error: paymentError, bump: bumpResult, paid, original } = await searchParams;
  const id = idFromSlugSegments(slug);
  const supabase = await createClient();
  const { profile } = await getCurrentUserAndProfileForRender();
  const [t, locale, displayCurrency] = await Promise.all([getTranslations("Listing"), getLocale(), getDisplayCurrency()]);
  const rates = displayCurrency ? await getExchangeRates() : null;

  const { data: listing } = await supabase
    .from("listings")
    .select(
      "id, title, description, source_language, metadata, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, shipping_cost_minor, offers_allowed, status, seller_id, category_id, location_id, created_at, published_at, boost_rank, view_count, price_check, check_reasons",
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
  const soldHerePromise = getSoldHereCount(listing.seller_id);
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
      locale === listing.source_language
        ? Promise.resolve({ data: null })
        : supabase.from("listing_translations").select("title, description").eq("listing_id", id).eq("language_code", locale).maybeSingle(),
    ]);
  const [sellerHasPhone, soldHereCount] = await Promise.all([sellerHasPhonePromise, soldHerePromise]);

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

  // Automatic translation (lib/listing-auto-translate.ts): shown with a "See original" link; a
  // translation identical to the original (the ad was already in this language) isn't labelled.
  // An ad without one for this language yet (older ads, or the free AI was busy when it was posted)
  // gets one in the background, ready for the next visitor; the free text models cost nothing.
  // Partner sellers' ads keep the posted title in every language; only the description is translated.
  const keepTitle = keepsOriginalTitle(seller?.username);
  const translated = !!translation && ((!keepTitle && translation.title !== listing.title) || translation.description !== listing.description);
  const showOriginal = translated && original === "1";
  if (!translation && locale !== listing.source_language && listing.status === "active") {
    after(() => translateListingInto(listing.id, listing.title, listing.description, locale).then(() => undefined));
  }
  const displayTitle = translated && !showOriginal && !keepTitle ? translation!.title : listing.title;
  const displayDescription = translated && !showOriginal ? translation!.description : listing.description;
  const buyUrl = listingBuyUrl(listing.metadata);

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
    // Per-day event for the seller's Performance chart (views + unique visitors).
    const h = await headers();
    recordListingEvent({
      listingId: listing.id,
      sellerProfileId: listing.seller_id,
      kind: "view",
      viewerKey: viewerKey({ profileId: profile?.id, ip: h.get("x-forwarded-for")?.split(",")[0]?.trim(), userAgent: h.get("user-agent") }),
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
      title={trust?.phoneVerified && trust.idVerified ? t("verifiedPhoneId") : trust?.phoneVerified ? t("verifiedPhone") : t("verifiedId")}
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
  // Photo and the chat/feedback switches (20260101010700), best effort.
  const { data: sellerExtra } = await createServiceClient()
    .from("profiles")
    .select("avatar_path, chats_disabled, reviews_disabled")
    .eq("id", listing.seller_id)
    .maybeSingle();
  const sellerAvatar = avatarUrl(sellerExtra?.avatar_path);
  const sellerChatsOff = !!sellerExtra?.chats_disabled;
  const sellerReviewsOff = !!sellerExtra?.reviews_disabled;
  const shopHref = seller?.username ? `/shop/${seller.username}` : null;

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

  // Details as "value over a small label" cells, two columns (single values first, then
  // multi-select groups such as car options).
  const characteristics: { key: string; label: string; value: React.ReactNode }[] = [];
  for (const [i, av] of (attributeValues ?? []).entries()) {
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
    if (!translation || rawValue == null) continue;
    const value = typeof rawValue === "boolean" ? (rawValue ? t("yes") : t("no")) : `${rawValue}${attr?.unit_code ? ` ${attr.unit_code}` : ""}`;
    characteristics.push({ key: `a${i}`, label: translation.name, value });
  }
  const multiGroups = new Map<string, { name: string; labels: string[] }>();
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
    const group = multiGroups.get(attr.stable_key) ?? { name, labels: [] as string[] };
    group.labels.push(label);
    multiGroups.set(attr.stable_key, group);
  }
  for (const [key, group] of multiGroups) {
    characteristics.push({
      key: `m${key}`,
      label: group.name,
      value: (
        <span className="flex flex-wrap gap-1">
          {group.labels.map((label) => (
            <span key={label} className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {label}
            </span>
          ))}
        </span>
      ),
    });
  }

  // "2 hours ago" under the title, in the visitor's language. Runs once per request on the
  // server, so reading the clock can't give results that differ between renders.
  const postedAt = new Date(listing.published_at ?? listing.created_at);
  // eslint-disable-next-line react-hooks/purity
  const postedNow = new Date(Date.now());
  const minutesAgo = Math.max(1, Math.round((postedNow.getTime() - postedAt.getTime()) / 60_000));
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const postedAgo =
    minutesAgo < 60
      ? rtf.format(-minutesAgo, "minute")
      : minutesAgo < 1440
        ? rtf.format(-Math.round(minutesAgo / 60), "hour")
        : minutesAgo < 30 * 1440
          ? rtf.format(-Math.round(minutesAgo / 1440), "day")
          : postedAt.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const placeLabel = location ? `${location.city}, ${getCountryName(location.country_code)}` : null;
  const shareUrl = `https://marketitnow.net${listingPath}`;
  const negotiable = listing.offers_allowed || listing.price_type === "bidding";
  const isBusinessSeller = seller?.account_type === "business" || seller?.business_subscription_status === "active";
  // A business seller's store addresses (20260101010600); none until the seller adds them.
  const stores: BusinessStore[] = isBusinessSeller ? await loadStores(supabase, listing.seller_id) : [];
  const chip = "inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/75";

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: productJsonLdString }} />
      <div className="mb-3">
        <BackButton />
      </div>
      <Breadcrumbs path={breadcrumbPath} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: photos, title, details, location, description, actions, share */}
        <div className="flex flex-col gap-4 lg:col-span-2">
          {isOwner && listing.status === "held" && (
            <div role="status" className="flex gap-3 rounded-xl border border-[#e89818]/40 bg-[#e89818]/10 p-4 text-sm">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-[#8a5700]" />
              <div className="flex flex-col gap-2">
                <p className="font-semibold">{t("held.ownerTitle")}</p>
                <p className="text-muted-foreground">
                  {(listing.check_reasons ?? []).includes("price_far_below") ? t("held.ownerBodyPrice") : t("held.ownerBodyOther")}
                </p>
                {isPhoneVerificationConfigured() && (
                  <Link href="/settings/phone" className={buttonVariants({ size: "sm", variant: "outline", className: "w-fit" })}>
                    {t("paused.confirmPhone")}
                  </Link>
                )}
              </div>
            </div>
          )}
          {isOwner && listing.status === "paused" && (
            <div role="status" className="flex gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-destructive" />
              <div className="flex flex-col gap-2">
                <p className="font-semibold">{t("paused.ownerTitle")}</p>
                <p className="text-muted-foreground">{isPhoneVerificationConfigured() ? t("paused.ownerBodySms") : t("paused.ownerBodyReview")}</p>
                {isPhoneVerificationConfigured() && (
                  <Link href="/settings/phone" className={buttonVariants({ size: "sm", className: "w-fit" })}>
                    {t("paused.confirmPhone")}
                  </Link>
                )}
              </div>
            </div>
          )}
          <div className="overflow-hidden rounded-xl border bg-card">
            {listing.status !== "active" && (
              <Badge variant="outline" className="m-3 mb-0">
                {listing.status}
              </Badge>
            )}
            <div className="p-3 pb-0">
              <PhotoGallery
                images={images}
                title={displayTitle}
                listingId={listing.id}
                initialFavorited={!!favoriteRow}
                signedIn={!!profile}
                favoriteCount={favoriteCount ?? 0}
                slideshow={slideshowApplies(categoryPath)}
              />
            </div>

            <div className="flex flex-col gap-4 p-5">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">{displayTitle}</h1>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {(listing.boost_rank ?? 0) > 0 && <span className="rounded border px-1.5 py-0.5 font-medium text-foreground/70">{t("promoted")}</span>}
                    {placeLabel && (
                      <span className="flex items-center gap-1">
                        <MapPin className="size-3.5" />
                        {placeLabel}, {postedAgo}
                      </span>
                    )}
                    {!placeLabel && <span>{postedAgo}</span>}
                  </div>
                  <span className="flex items-center gap-1">
                    <Eye className="size-3.5" />
                    {t("viewCount", { count: listing.view_count ?? 0 })}
                  </span>
                </div>
              </div>

              {characteristics.length > 0 && (
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t pt-4 text-sm">
                  {characteristics.map((c) => (
                    <div key={c.key}>
                      <dd className="font-medium">{c.value}</dd>
                      <dt className="text-[10px] tracking-wide text-muted-foreground uppercase">{c.label}</dt>
                    </div>
                  ))}
                </dl>
              )}

              <StoreAddressBlock stores={stores} now={postedNow} />

              {placeLabel && (
                <div className="border-t pt-4">
                  <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                    <MapPin className="size-4" />
                    {placeLabel}
                  </h2>
                  <iframe
                    title={t("mapTitle", { place: placeLabel })}
                    src={`https://www.google.com/maps?q=${encodeURIComponent(placeLabel)}&output=embed`}
                    className="aspect-video w-full rounded-lg border"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              )}

              <section className="border-t pt-4">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold">{t("description")}</h2>
                  {/* Scoped to the description only, not every control around it. */}
                  <ListenButton selector="#listing-description" listingId={listing.id} />
                </div>
                <div id="listing-description">
                  <RichDescription text={displayDescription ?? ""} />
                </div>
                {translated && (
                  <p className="mt-3 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground" data-testid="translation-note">
                    <Languages className="size-3.5" aria-hidden />
                    {showOriginal ? t("showingOriginal") : t("translatedAuto")}
                    <span aria-hidden>·</span>
                    <Link href={showOriginal ? listingPath : `${listingPath}?original=1`} scroll={false} className="underline underline-offset-2 hover:text-foreground">
                      {showOriginal ? t("seeTranslation") : t("seeOriginal")}
                    </Link>
                  </p>
                )}
              </section>

              {buyUrl && (
                <div className="flex flex-col gap-1.5">
                  <a
                    href={buyUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow ugc"
                    data-testid="buy-link"
                    className={buttonVariants({ size: "lg", className: "w-full gap-2" })}
                  >
                    <ExternalLink className="size-4" aria-hidden />
                    {t("buyAt", { site: new URL(buyUrl).hostname.replace(/^www\./, "") })}
                  </a>
                  {/* Any seller can add a link, so buyers are told it leaves the site; MarketitNow's own partner accounts are exempt. */}
                  {!keepTitle && <p className="text-center text-xs text-muted-foreground" data-testid="buy-note">{t("buyNote")}</p>}
                </div>
              )}

              {!isOwner && (
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  {sellerHasPhone &&
                    (profile ? (
                      <div className="min-w-44">
                        <PhoneRevealButton listingId={listing.id} />
                      </div>
                    ) : (
                      <a href={signInHref("call", listingPath)} className={buttonVariants({ className: "gap-1.5" })}>
                        <Phone className="size-4" />
                        {t("signInToViewNumber")}
                      </a>
                    ))}
                  {listing.offers_allowed && !listing.is_reserved && (
                    <a href="#make-offer" className={OUTLINE_GREEN}>
                      <HandCoins className="size-4" />
                      {t("makeAnOffer")}
                    </a>
                  )}
                  <RequestCallbackButton listingId={listing.id} title={displayTitle} signedIn={!!profile} />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                <span className="mr-1 text-xs text-muted-foreground">{t("shareOn")}</span>
                <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer" className="rounded-md bg-[#3b5998] px-2.5 py-1 text-xs font-medium text-white">
                  Facebook
                </a>
                <a href={`mailto:?subject=${encodeURIComponent(displayTitle)}&body=${encodeURIComponent(shareUrl)}`} className="rounded-md bg-[#d93025] px-2.5 py-1 text-xs font-medium text-white">
                  {t("shareEmail")}
                </a>
                <a href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(displayTitle)}`} target="_blank" rel="noopener noreferrer" className="rounded-md bg-black px-2.5 py-1 text-xs font-medium text-white">
                  X
                </a>
                <a href={`https://wa.me/?text=${encodeURIComponent(`${displayTitle} ${shareUrl}`)}`} target="_blank" rel="noopener noreferrer" className="rounded-md bg-[#1a7f45] px-2.5 py-1 text-xs font-medium text-white">
                  WhatsApp
                </a>
              </div>

              {isOwner && (
                <div className="flex flex-wrap gap-2 border-t pt-4">
                  <Link href={`/listings/edit/${listing.id}`} className={buttonVariants({ variant: "outline" })}>
                    {t("edit")}
                  </Link>
                  <MarkSoldButton listingId={listing.id} status={listing.status} labels={markSoldLabels(t)} />
                  {listing.status === "active" && (
                    <form action={toggleListingReserved.bind(null, listing.id, !listing.is_reserved)}>
                      <Button type="submit" variant="outline">
                        {listing.is_reserved ? t("unmarkReserved") : t("markReserved")}
                      </Button>
                    </form>
                  )}
                  <DeleteListingButton listingId={listing.id} />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Heart className="size-3.5" />
                  {t("saveCount", { count: favoriteCount ?? 0 })}
                </span>
                {/* The listing's own id, shortened: enough to identify it in a report or support chat. */}
                <span>{t("adReferenceNumber", { number: listing.id.slice(0, 8).toUpperCase() })}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: price, seller, report, safety tips, sell one like this */}
        <div className="flex flex-col gap-4">
          <Card size="sm">
            <CardContent className="flex flex-col gap-2">
              <p className="text-2xl font-bold">
                <ListingPrice priceType={listing.price_type} minorUnits={listing.price_minor} currency={listing.currency_code} displayCurrency={displayCurrency} rates={rates?.rates ?? null} locale={locale} />
              </p>
              <div className="flex flex-wrap gap-1.5">
                {negotiable && <span className={chip}>{t("negotiable")}</span>}
                {showDelivery && listing.pickup_available && <span className={chip}>{t("pickup")}</span>}
                {showDelivery && listing.delivery_available && (
                  <span className={chip}>
                    {listing.shipping_cost_minor ? t("shippingCostAmount", { amount: formatPrice(listing.shipping_cost_minor, listing.currency_code, locale) }) : t("freeShipping")}
                  </span>
                )}
              </div>
              {priceCheck && (
                <p
                  className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    { below: "bg-[#1a7f45]/10 text-[#166b3a]", fair: "bg-[#082040]/8 text-[#082040]", above: "bg-[#e89818]/15 text-[#8a5700]" }[priceCheck.verdict]
                  }`}
                >
                  {t({ below: "priceBelowMarket", fair: "priceFair", above: "priceAboveMarket" }[priceCheck.verdict])}
                  <span className="font-normal opacity-80">· {t("priceComparedWith", { count: priceCheck.count })}</span>
                </p>
              )}
              {listing.price_check === "below_average" && !isOwner && (
                <p className="text-xs text-muted-foreground">{t("held.priceBelowNote")}</p>
              )}
              {listing.is_reserved && (
                <p className="rounded-md border border-[#e89818]/40 bg-[#e89818]/10 px-3 py-2 text-sm font-medium text-[#8a5700]">{t("reservedNotice")}</p>
              )}
              {!isOwner &&
                trust?.whatsapp &&
                (profile ? (
                  <WhatsAppButton listingId={listing.id} title={displayTitle} />
                ) : (
                  <a href={signInHref("whatsapp", listingPath)} className={buttonVariants({ variant: "outline", className: "w-full gap-1.5" })}>
                    <MessageCircle className="size-4" />
                    {t("signInForWhatsapp")}
                  </a>
                ))}
              {quickSpecs.length > 0 && (
                <div className="mt-1 grid grid-cols-2 gap-2 border-t pt-3">
                  {quickSpecs.map(({ key, icon: Icon, label }) => (
                    <div key={key} className="flex items-center gap-2 text-sm">
                      <Icon className="size-4 shrink-0 text-primary-ink" />
                      <span className="truncate font-medium">{label}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {orderResult === "canceled" && <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Payment canceled — nothing was charged.</p>}
          {paymentError === "seller_not_ready" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">This seller hasn&apos;t set up payments yet — message them to arrange payment another way.</p>
          )}
          {paymentError === "bump_cooldown" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">This listing was already bumped in the last 24 hours — try again later.</p>
          )}
          {paymentError && paymentError !== "seller_not_ready" && paymentError !== "bump_cooldown" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-destructive">Something went wrong starting that payment — try again.</p>
          )}
          {bumpResult === "success" && (
            <p className="rounded-md border border-[#008200]/30 bg-[#008200]/5 p-3 text-sm text-[#008200]">Bumped! This listing is back at the top of the results.</p>
          )}
          {bumpResult === "canceled" && <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Bump canceled — nothing was charged.</p>}
          {paid === "bump" && (
            <p className="rounded-md border border-[#008200]/30 bg-[#008200]/5 p-3 text-sm text-[#008200]">Paid. This ad is back at the top of the results.</p>
          )}
          {paid === "home" && (
            <p className="rounded-md border border-[#008200]/30 bg-[#008200]/5 p-3 text-sm text-[#008200]">Paid. This ad is now featured on the homepage.</p>
          )}
          {paid === "boost" && (
            <p className="rounded-md border border-[#008200]/30 bg-[#008200]/5 p-3 text-sm text-[#008200]">Paid. Your boost is now active on this ad.</p>
          )}
          {paid === "not_applied" && (
            <p className="rounded-md border border-dashed p-3 text-sm text-destructive">Your payment went through, but we couldn&apos;t apply it to this ad (it may be inactive, or was bumped in the last 24 hours). Contact support and we&apos;ll fix it or refund you.</p>
          )}

          {canDirectBuy && (
            <Card size="sm" className="border-[#008200]/30 bg-[#008200]/5">
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#008200]" />
                  <div className="text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">Direct Buy — pay securely through MarketitNow</p>
                    <p className="mt-0.5">
                      Item price {formatPrice(listing.price_minor ?? 0, listing.currency_code, locale)} + buyer protection fee {formatPrice(buyerFeeMinor, listing.currency_code, locale)} ={" "}
                      {formatPrice((listing.price_minor ?? 0) + buyerFeeMinor, listing.currency_code, locale)} total.
                    </p>
                    <p className="mt-1">{t("protectedPaymentNote")}</p>
                  </div>
                </div>
                {(!offerPostnl || listing.pickup_available) && (
                  <form action={startOrderPayment.bind(null, listing.id, "pickup")}>
                    <Button type="submit" className="w-full gap-1.5">
                      <ShieldCheck className="size-4" />
                      {offerPostnl ? "Buy & collect" : "Buy now"} — {formatPrice((listing.price_minor ?? 0) + buyerFeeMinor, listing.currency_code, locale)}
                    </Button>
                  </form>
                )}
                {offerPostnl && (
                  <form action={startOrderPayment.bind(null, listing.id, "postnl")}>
                    <Button type="submit" variant={listing.pickup_available ? "outline" : "default"} className="w-full gap-1.5">
                      <Truck className="size-4" />
                      Buy & ship with PostNL — {formatPrice((listing.price_minor ?? 0) + buyerFeeMinor + postnlPriceMinor, listing.currency_code, locale)}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          )}

          {!isOwner && (
            <Card size="sm">
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#082040]/8 text-lg font-semibold text-[#082040]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {sellerAvatar ? <img src={sellerAvatar} alt="" className="size-full object-cover" /> : sellerInitial}
                  </div>
                  <div className="min-w-0 flex-1">
                    {shopHref ? (
                      <Link href={shopHref} className="block truncate font-semibold hover:text-brand-green hover:underline">
                        {sellerName}
                      </Link>
                    ) : (
                      <p className="truncate font-semibold">{sellerName}</p>
                    )}
                    <div className="mt-1 flex flex-wrap gap-1">
                      <span className={chip}>{tenureLabel}</span>
                      {verifiedBadge}
                      {isBusinessSeller && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#008848]/10 px-2 py-0.5 text-[10px] font-semibold text-[#046637]">
                          <Building2 className="size-3" /> {t("businessSeller")}
                        </span>
                      )}
                    </div>
                    {(lastSeenLabel || responseLabel) && (
                      <p className="mt-1 text-[11px] text-muted-foreground">{[lastSeenLabel, responseLabel].filter(Boolean).join(" · ")}</p>
                    )}
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {reviewCount ? t("reviewSummary", { rating: reviewAverage ?? "0.0", count: reviewCount }) : t("noReviewsYet")}{" "}
                      {(reviewCount || !sellerReviewsOff) && (
                        <Link href={`/experiences/${listing.seller_id}`} className="inline-block py-1 underline hover:text-foreground">
                          {reviewCount ? t("seeAll") : t("beTheFirstReview")}
                        </Link>
                      )}
                    </p>
                    {soldHereCount > 0 && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-[#046637]">
                        <HandCoins className="size-3" /> {t("soldHereCount", { count: soldHereCount })}
                      </p>
                    )}
                  </div>
                </div>

                {seller?.website_url && (
                  <a href={seller.website_url} target="_blank" rel="noopener noreferrer nofollow" className={buttonVariants({ variant: "outline", className: "w-full gap-1.5" })}>
                    <Globe className="size-4" />
                    {t("website")}
                  </a>
                )}
                {sellerHasPhone &&
                  (profile ? (
                    <PhoneRevealButton listingId={listing.id} />
                  ) : (
                    <a href={signInHref("call", listingPath)} className={buttonVariants({ className: "w-full gap-1.5" })}>
                      <Phone className="size-4" />
                      {t("signInToViewNumber")}
                    </a>
                  ))}
                {sellerChatsOff ? (
                  <p className="rounded-lg bg-muted px-3 py-2 text-center text-xs text-muted-foreground">{t("chatsOff")}</p>
                ) : profile ? (
                  <form action={messageSellerAction.bind(null, listing.id)}>
                    <Button type="submit" variant={sellerHasPhone ? "outline" : "default"} className="w-full gap-1.5">
                      <MessageCircle className="size-4" />
                      {t("startChat")}
                    </Button>
                  </form>
                ) : (
                  <a href={signInHref("message", listingPath)} className={buttonVariants({ variant: sellerHasPhone ? "outline" : "default", className: "w-full gap-1.5" })}>
                    <MessageCircle className="size-4" />
                    {t("signInToMessage")}
                  </a>
                )}

                <div className="flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
                  <span>{t("otherActiveListings", { count: otherListingsCount ?? 0 })}</span>
                  {profile && (
                    <form action={followRow ? unfollowSeller : followSeller}>
                      <input type="hidden" name="sellerProfileId" value={listing.seller_id} />
                      <input type="hidden" name="returnTo" value={listingPath} />
                      <Button type="submit" variant={followRow ? "secondary" : "outline"} size="sm" className="gap-1.5">
                        {followRow ? <UserCheck className="size-3.5" /> : <UserPlus className="size-3.5" />}
                        {followRow ? t("following") : t("follow")}
                      </Button>
                    </form>
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {seller?.account_type === "business" ? t("businessSellerNotice") : t("privateSellerNotice")}{" "}
                  <Link href="/safety" className="underline hover:text-foreground">
                    {t("learnMore")}
                  </Link>
                </p>
              </CardContent>
            </Card>
          )}

          {!isOwner && listing.offers_allowed && !listing.is_reserved && (
            <div id="make-offer" className="scroll-mt-24">
              <OfferBox listingId={listing.id} currencyCode={listing.currency_code} signedIn={!!profile} />
            </div>
          )}

          {publicBids && (
            <Card size="sm">
              <CardContent>
                <h2 className="mb-2 text-sm font-semibold">{t("bidsTitle")}</h2>
                {publicBids.length > 0 ? (
                  <ul className="flex flex-col gap-1.5">
                    {publicBids.map((b, i) => (
                      <li key={`${b.created_at}-${i}`} className="flex items-center justify-between rounded-md border p-2 text-sm">
                        <span>
                          {b.bidder_name}
                          <span className="ml-2 text-xs text-muted-foreground">{new Date(b.created_at).toLocaleDateString(locale, { day: "numeric", month: "short" })}</span>
                        </span>
                        <span className="font-medium">{formatPrice(b.amount_minor, b.currency_code)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("noBidsYet")}</p>
                )}
              </CardContent>
            </Card>
          )}

          {offers && offers.length > 0 && (
            <Card size="sm">
              <CardContent>
                <h2 className="mb-2 text-sm font-semibold">{isOwner ? t("offersCount", { count: offers.length }) : t("yourOffers")}</h2>
                <ul className="flex flex-col gap-2">
                  {offers.map((o) => {
                    const buyer = Array.isArray(o.profiles_public) ? o.profiles_public[0] : o.profiles_public;
                    const statusLabel = o.status === "accepted" ? t("offerAccepted") : o.status === "declined" ? t("offerDeclined") : t("offerPending");
                    return (
                      <li key={o.id} className="flex flex-col gap-2 rounded-md border p-2 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className={isOwner ? "min-w-0 truncate" : "text-muted-foreground"}>{isOwner ? buyer?.display_name || buyer?.username || t("aBuyer") : statusLabel}</span>
                          <span className="shrink-0 font-medium">{formatPrice(o.amount_minor, o.currency_code, locale)}</span>
                        </div>
                        {isOwner &&
                          (o.status === "pending" ? (
                            <div className="flex gap-2">
                              {(["accepted", "declined"] as const).map((decision) => (
                                <form key={decision} action={respondToOffer} className="flex-1">
                                  <input type="hidden" name="offer_id" value={o.id} />
                                  <input type="hidden" name="decision" value={decision} />
                                  <Button type="submit" size="sm" variant={decision === "accepted" ? "default" : "outline"} className="w-full">
                                    {decision === "accepted" ? t("acceptOffer") : t("declineOffer")}
                                  </Button>
                                </form>
                              ))}
                            </div>
                          ) : (
                            <Badge variant={o.status === "accepted" ? "default" : "outline"} className="self-start">
                              {statusLabel}
                            </Badge>
                          ))}
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          )}

          <Card size="sm">
            <CardContent>
              <SaveShareBar listingId={listing.id} title={listing.title} initialFavorited={!!favoriteRow} signedIn={!!profile} />
            </CardContent>
          </Card>

          {!isOwner && (
            <>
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
              <Card size="sm">
                <CardContent>
                  <Link href="/listings/new" className={`${OUTLINE_GREEN} w-full`}>
                    {t("postAdLikeThis")}
                  </Link>
                </CardContent>
              </Card>
            </>
          )}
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
