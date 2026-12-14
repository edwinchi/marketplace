import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getCategoryPath, getCategoryDirectory, getCategoryDescendantIds, getCategoriesAndAttributes } from "@/lib/categories";
import { getNumericSetting } from "@/lib/numeric-settings";
import { HERO_BANNER } from "@/lib/hero-banner";
import { getCategoryCollageImage } from "@/lib/category-collage";
import { getCarsLandingData, type CarsFilters } from "@/lib/cars-landing";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ListingGrid } from "@/components/listing-grid";
import { CategoryDirectoryGrid } from "@/components/category-directory-grid";
import { CategoryHero } from "@/components/category-hero";
import { CategoryQuickNav } from "@/components/category-quicknav";
import { CategoryFeedTabs } from "@/components/category-feed-tabs";
import { CarsLanding } from "@/components/cars-landing";
import { Badge } from "@/components/ui/badge";
import { idFromSlugSegments, breadcrumbSlugPath, slugPath } from "@/lib/slug";

const CARS_TYPE_STABLE_KEYS = new Set([
  "cars-passenger-cars",
  "cars-electric-cars",
  "cars-classic-cars",
  "cars-convertibles",
  "cars-suvs-and-crossovers",
  "cars-vans-and-commercial-vehicles",
]);

// profiles_public!listings_seller_id_fkey (not just "profiles_public"): favorites also links
// listings to profiles (many-to-many via profile_id/listing_id), so PostgREST can't tell which
// relationship "profiles_public(...)" means once both exist — it errors rather than picking one.
// profiles_public (a view exposing only public-safe columns), not the profiles table directly --
// see supabase/migrations/20260101006000_profiles_rls_lockdown.sql.
const LISTING_SELECT =
  "id, title, description, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, published_at, boost_rank, locations(city), profiles_public!listings_seller_id_fkey(display_name, username, account_type, email_verified), listing_media(storage_key, sort_order)";
// Filtering by an embedded resource's column (locations.city) requires an inner join in
// PostgREST's embed syntax — a plain left-embed silently ignores that filter (same gotcha
// app/page.tsx's own city filter already works around).
// "Verified sellers only" (?verified=1): the same columns, with the seller join made inner so the
// email_verified filter drops ads from unverified sellers (supabase/migrations/20260101010000).
const LISTING_SELECT_VERIFIED =
  "id, title, description, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, published_at, boost_rank, locations(city), profiles_public!listings_seller_id_fkey!inner(display_name, username, account_type, email_verified), listing_media(storage_key, sort_order)";
const LISTING_SELECT_NEAR_YOU_VERIFIED =
  "id, title, description, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, published_at, boost_rank, locations!inner(city), profiles_public!listings_seller_id_fkey!inner(display_name, username, account_type, email_verified), listing_media(storage_key, sort_order)";

const LISTING_SELECT_NEAR_YOU =
  "id, title, description, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, published_at, boost_rank, locations!inner(city), profiles_public!listings_seller_id_fkey(display_name, username, account_type, email_verified), listing_media(storage_key, sort_order)";

// Every category page previously fell through to the root layout's generic "MarketitNow — Buy and
// sell across African markets" title/description on every one of the ~2,630 category pages --
// meaning Google saw the exact same title for Cars, Kitchen & Tableware, and everything else. This
// gives each one a real, distinct title built from its own breadcrumb, which is the single
// highest-leverage SEO fix available here (an existing, already-crawlable page, not a new route).
export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const id = idFromSlugSegments(slug);
  const [path, t] = await Promise.all([getCategoryPath(id), getTranslations("Categories")]);
  if (path.length === 0) return {};

  const name = path[path.length - 1].name;
  const breadcrumb = path.map((n) => n.name).join(" > ");
  const canonicalPath = `/categories/${breadcrumbSlugPath(path.slice(0, -1), name, id)}`;
  const title = t("metaTitle", { name });
  const description = t("metaDescription", { name, breadcrumb });

  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: { title, description, url: canonicalPath, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

function parseNum(v: string | undefined) {
  if (!v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function toArray(v: string | string[] | undefined): string[] | undefined {
  if (!v) return undefined;
  const arr = Array.isArray(v) ? v : [v];
  return arr.length > 0 ? arr : undefined;
}

// Non-leaf categories (has children) show a subcategory directory *and* a live listing feed below
// it (For You / Near You tabs) on the same page — a hub, not just a link directory, so the page
// still feels alive before someone drills into a subcategory. Leaf categories show the same feed
// pattern without the directory above it, for a consistent feel across every depth of the category
// tree. "Cars" specifically gets a dedicated, richer landing page (see components/cars-landing.tsx)
// — real filters, real listings, real brand/city browse, no fabricated stats or content.
//
// The URL mirrors the full breadcrumb chain (e.g. /categories/home-interior/kitchen-tableware) —
// only the trailing segment's id suffix is actually looked up (idFromSlugSegments), every segment
// before it is purely decorative, so a stale ancestor slug in a bookmarked/shared link never
// breaks the page.
export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<{
    type?: string; brand?: string; city?: string;
    priceMin?: string; priceMax?: string; yearMin?: string; yearMax?: string;
    mileageMin?: string; mileageMax?: string;
    fuelType?: string | string[]; transmission?: string | string[]; condition?: string | string[];
    sellerType?: string; priceType?: string; page?: string; verified?: string;
  }>;
}) {
  const { slug } = await params;
  const id = idFromSlugSegments(slug);
  const [path, directory, { topLevelCategories }, t, collapsedLimit] = await Promise.all([
    getCategoryPath(id),
    getCategoryDirectory(id),
    getCategoriesAndAttributes(),
    getTranslations("Categories"),
    getNumericSetting("category_group_collapsed_limit"),
  ]);
  if (!directory.self) notFound();

  const breadcrumbPath = path.map((n) => ({ id: n.id, name: n.name }));
  const topLevelActiveId = path[0]?.id;
  const categoryName = path[path.length - 1]?.name ?? "";
  // BreadcrumbList structured data -- makes Google render the actual category trail (Home > Cars >
  // SUVs...) in the search snippet instead of a raw URL, and is a real relevance signal for how
  // this page fits the site's hierarchy. path[0..i] mirrors how breadcrumbSlugPath itself builds a
  // URL for an ancestor: every segment up to and including position i.
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://marketitnow.net/" },
      ...path.map((node, i) => ({
        "@type": "ListItem",
        position: i + 2,
        name: node.name,
        item: `https://marketitnow.net/categories/${breadcrumbSlugPath(path.slice(0, i), node.name, node.id)}`,
      })),
    ],
  };
  const breadcrumbJsonLdScript = <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />;

  // This category's own photos, blended into one background in the homepage banner's style
  // (lib/category-collage.ts, scripts/gen-category-heroes.mjs); the homepage banner if a top-level
  // category has none yet.
  const heroBanner = getCategoryCollageImage(path[0]?.stableKey) ?? HERO_BANNER;

  if (directory.self.stableKey === "cars") {
    const sp = await searchParams;
    const filters: CarsFilters = {
      type: sp.type || undefined,
      brand: sp.brand || undefined,
      city: sp.city || undefined,
      priceMin: parseNum(sp.priceMin),
      priceMax: parseNum(sp.priceMax),
      yearMin: parseNum(sp.yearMin),
      yearMax: parseNum(sp.yearMax),
      mileageMin: parseNum(sp.mileageMin),
      mileageMax: parseNum(sp.mileageMax),
      fuelType: toArray(sp.fuelType),
      transmission: toArray(sp.transmission),
      condition: toArray(sp.condition),
      sellerType: sp.sellerType === "private" || sp.sellerType === "business" ? sp.sellerType : undefined,
      priceType: sp.priceType === "fixed" || sp.priceType === "bidding" ? sp.priceType : undefined,
      page: parseNum(sp.page),
    };
    const supabase = await createClient();
    const { profile } = await getCurrentUserAndProfileForRender();
    const [
      carsRootDescendantIds,
      { data: favorites },
      { listings, totalMatches, totalUnfiltered, page, totalPages, cities, brandCounts, fuelTypeCounts, transmissionCounts, conditionCounts, sellerTypeCounts },
      { data: browseMakes },
    ] = await Promise.all([
      getCategoryDescendantIds(id),
      profile
        ? supabase.from("favorites").select("listing_id").eq("profile_id", profile.id)
        : Promise.resolve({ data: [] as { listing_id: string }[] | null }),
      getCarsLandingData(id, filters),
      supabase.from("vehicle_makes").select("id, name").order("name"),
    ]);
    const { count: activeCount } = await supabase
      .from("listings")
      .select("id", { count: "exact", head: true })
      .eq("status", "active")
      .in("category_id", carsRootDescendantIds);

    return (
      <>
        {breadcrumbJsonLdScript}
        {/* The Cars background, shown whole like every other category's (components/category-hero.tsx):
            11 CC0 / public-domain car photos blended into one image, chosen so no manufacturer
            badge is readable. */}
        <CategoryHero src={heroBanner}>
          <h1 className="hero-text-halo text-primary-ink text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">Advertise a used or new car</h1>
          <p className="hero-text-halo mt-1 max-w-md text-sm font-medium text-[#046637] sm:text-base">
            Practical, sporty, or electric — browse real listings, or list your own for free.
          </p>
          <p className="hero-text-halo mt-1 text-sm font-semibold text-[#082040]">
            {(activeCount ?? 0) > 0
              ? `${activeCount} ${activeCount === 1 ? "car" : "cars"} available now`
              : "Be the first to list a car"}
          </p>
        </CategoryHero>
        <div className="mx-auto w-full max-w-[1600px] px-4 pt-5 sm:px-6 lg:px-8">
          <Breadcrumbs path={breadcrumbPath} />
          <CategoryQuickNav categories={topLevelCategories} activeId={topLevelActiveId} className="mt-4" />
        </div>
        <CarsLanding
          carsRootId={id}
          // The 6 real vehicle-type subcategories this page's pills/tiles were designed around, by
          // explicit stable_key allowlist -- the taxonomy import added ~93 more direct children
          // under Cars (brand names, "Trucks", "Delivery Vans", etc.), most without any
          // "-grp-" marker to filter on, so an allowlist is the only reliable way to keep just these six.
          subcategories={directory.children
            .filter((c) => CARS_TYPE_STABLE_KEYS.has(c.stableKey))
            .map((c) => ({ id: c.id, name: c.name, stableKey: c.stableKey, href: `/categories/${breadcrumbSlugPath(breadcrumbPath, c.name, c.id)}` }))}
          listings={listings}
          totalMatches={totalMatches}
          totalUnfiltered={totalUnfiltered}
          page={page}
          totalPages={totalPages}
          brandCounts={brandCounts}
          fuelTypeCounts={fuelTypeCounts}
          transmissionCounts={transmissionCounts}
          conditionCounts={conditionCounts}
          sellerTypeCounts={sellerTypeCounts}
          cities={cities}
          browseMakes={browseMakes ?? []}
          favoritedIds={new Set((favorites ?? []).map((f) => f.listing_id))}
          signedIn={!!profile}
          filters={filters}
        />
      </>
    );
  }

  const supabase = await createClient();
  const { profile } = await getCurrentUserAndProfileForRender();
  const descendantIds = await getCategoryDescendantIds(id);
  const verifiedOnly = (await searchParams).verified === "1";

  // "Near You" has no real geodistance search behind it (nothing in this codebase computes
  // lat/lng distance for general listings) -- it's a real but coarser proxy: same-city match
  // against the signed-in user's own profile city. Graceful when there's nothing to match on:
  // shows the same feed as "For You" plus an honest hint, rather than a fake "near you" result.
  const [{ data: myCityRow }, { data: forYouListings, error: forYouError }, { data: favorites }] = await Promise.all([
    profile ? supabase.from("profiles").select("preferred_city").eq("id", profile.id).single() : Promise.resolve({ data: null }),
    verifiedOnly
      ? supabase.from("listings").select(LISTING_SELECT_VERIFIED).eq("status", "active").in("category_id", descendantIds).eq("profiles_public.email_verified", true).order("boost_rank", { ascending: false }).order("published_at", { ascending: false }).limit(24)
      : supabase.from("listings").select(LISTING_SELECT).eq("status", "active").in("category_id", descendantIds).order("boost_rank", { ascending: false }).order("published_at", { ascending: false }).limit(24),
    profile
      ? supabase.from("favorites").select("listing_id").eq("profile_id", profile.id)
      : Promise.resolve({ data: [] as { listing_id: string }[] | null }),
  ]);
  // A query error here previously rendered as an indistinguishable "no listings yet" empty state
  // (see agents.md §12) — logging server-side, not swallowing it, is the cheap fix that would
  // have surfaced that bug immediately instead of needing a manual repro to find it.
  if (forYouError) console.error("Category listings query failed:", forYouError);
  const favoritedIds = new Set((favorites ?? []).map((f) => f.listing_id));

  // ItemList structured data for the default (For You) feed -- tells Google this page is a list of
  // real product listings, not just a bare category label, which is what backs a search-result
  // carousel/rich-list treatment rather than a single blue link. Listing pages already carry their
  // own Product/Offer JSON-LD (app/listings/[...slug]/page.tsx); this is the complementary "this
  // page indexes these N items" signal for the category/feed page itself.
  const itemListJsonLd =
    forYouListings && forYouListings.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          itemListElement: forYouListings.map((listing, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: `https://marketitnow.net/listings/${slugPath(listing.title, listing.id)}`,
          })),
        }
      : null;
  const itemListJsonLdScript = itemListJsonLd ? (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }} />
  ) : null;

  const myCity = myCityRow?.preferred_city ?? null;
  const { data: nearYouListings } = myCity
    ? verifiedOnly
      ? await supabase
          .from("listings")
          .select(LISTING_SELECT_NEAR_YOU_VERIFIED)
          .eq("status", "active")
          .in("category_id", descendantIds)
          .ilike("locations.city", myCity)
          .eq("profiles_public.email_verified", true)
          .order("boost_rank", { ascending: false })
          .order("published_at", { ascending: false })
          .limit(24)
      : await supabase
        .from("listings")
        .select(LISTING_SELECT_NEAR_YOU)
        .eq("status", "active")
        .in("category_id", descendantIds)
        .ilike("locations.city", myCity)
        .order("boost_rank", { ascending: false })
        .order("published_at", { ascending: false })
        .limit(24)
    : { data: forYouListings };

  // EU ranking transparency (Omnibus Directive / UCPD Annex I 11a): these feeds put paid
  // "promoted" listings (boost_rank) first, so say so and name the main ranking factor.
  // Marktplaats shows the same kind of note under every result list.
  const rankingNote = <p className="mt-4 text-xs text-muted-foreground">{t("rankingNote")}</p>;

  const verifiedToggle = (
    <Link
      href={verifiedOnly ? { query: {} } : { query: { verified: "1" } }}
      scroll={false}
      aria-pressed={verifiedOnly}
      className={`mb-4 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors ${
        verifiedOnly ? "border-[#1a7f45] bg-[#1a7f45]/10 text-[#166b3a]" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <BadgeCheck className="size-4" />
      {t("verifiedSellersOnly")}
    </Link>
  );

  const feedTabs = (
    <CategoryFeedTabs
      forYouContent={
        <>
          {verifiedToggle}
          <ListingGrid listings={forYouListings ?? []} favoritedIds={favoritedIds} signedIn={!!profile} />
          {!forYouListings?.length && <p className="py-8 text-center text-muted-foreground">{t("noListingsInCategory")}</p>}
          {rankingNote}
        </>
      }
      nearYouContent={
        <>
          {verifiedToggle}
          {!myCity && (
            <p className="mb-4 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              {t.rich("setCityHint", {
                preferences: (chunks) => (
                  <Link href="/my-account/preferences/location" className="underline hover:text-foreground">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          )}
          <ListingGrid listings={nearYouListings ?? []} favoritedIds={favoritedIds} signedIn={!!profile} />
          {!nearYouListings?.length && <p className="py-8 text-center text-muted-foreground">{t("noListingsInCategory")}</p>}
          {rankingNote}
        </>
      }
    />
  );

  if (directory.children.length > 0) {
    // Every group and leaf link mirrors the full breadcrumb chain down to itself -- groups sit one
    // level under the current page (breadcrumbPath), their leaves one level further under the group.
    const groups = directory.children.map((group) => ({
      id: group.id,
      name: group.name,
      href: `/categories/${breadcrumbSlugPath(breadcrumbPath, group.name, group.id)}`,
      children: group.children.map((leaf) => ({
        id: leaf.id,
        name: leaf.name,
        href: `/categories/${breadcrumbSlugPath([...breadcrumbPath, { id: group.id, name: group.name }], leaf.name, leaf.id)}`,
      })),
    }));

    return (
      <>
        {breadcrumbJsonLdScript}
        {itemListJsonLdScript}
        {/* The category's blended photo background, shown whole (components/category-hero.tsx). */}
        <CategoryHero src={heroBanner}>
          <h1 className="hero-text-halo text-primary-ink text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">
            {t("heroHeadingPrefix")}
            <br />
            {t("heroHeadingLine2", { name: categoryName })}
          </h1>
          <p className="hero-text-halo mt-1 text-sm font-medium text-[#046637] sm:text-base">{t("heroSubtext")}</p>
        </CategoryHero>
        <div className="relative mx-auto w-full max-w-[1600px] px-4 pt-5 pb-8 sm:px-6 lg:px-8">
          <Breadcrumbs path={breadcrumbPath} />
          <CategoryQuickNav categories={topLevelCategories} activeId={topLevelActiveId} className="mt-4 mb-6" />
          <CategoryDirectoryGrid groups={groups} collapsedLimit={collapsedLimit} />

          <div className="my-10 border-t" />
          {feedTabs}
        </div>
      </>
    );
  }

  // Removable filter chips, one per breadcrumb level — × on a chip goes up to its parent
  // category (or Home for the top-level chip), approximating "remove this filter".
  const chips = breadcrumbPath.map((crumb, i) => ({
    ...crumb,
    removeHref: i === 0 ? "/" : `/categories/${breadcrumbSlugPath(breadcrumbPath.slice(0, i - 1), breadcrumbPath[i - 1].name, breadcrumbPath[i - 1].id)}`,
  }));

  return (
    <>
      {breadcrumbJsonLdScript}
      {itemListJsonLdScript}
      {/* The category's blended photo background, shown whole (components/category-hero.tsx). */}
      <CategoryHero src={heroBanner}>
        <h1 className="hero-text-halo text-primary-ink text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">
          {t("heroHeadingPrefix")}
          <br />
          {t("heroHeadingLine2", { name: categoryName })}
        </h1>
        <p className="hero-text-halo mt-1 text-sm font-medium text-[#046637] sm:text-base">{t("heroSubtext")}</p>
      </CategoryHero>
      <div className="relative mx-auto w-full max-w-[1600px] px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <Breadcrumbs path={breadcrumbPath} />
      <CategoryQuickNav categories={topLevelCategories} activeId={topLevelActiveId} className="mt-4 mb-6" />

      <div className="mb-6 flex flex-wrap items-center gap-2">
        {chips.map((chip) => (
          <Link key={chip.id} href={chip.removeHref} className="transition-transform duration-150 hover:-translate-y-0.5">
            <Badge variant="secondary" className="gap-1">
              {chip.name} ×
            </Badge>
          </Link>
        ))}
      </div>

      {feedTabs}
      </div>
    </>
  );
}
