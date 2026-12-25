import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getActiveCategoryCounts, departmentCountLabel } from "@/lib/departments";
import { singleParams, type BrowseParams } from "@/lib/browse";
import { BrowseView } from "@/components/search/browse-view";
import { getTranslations } from "next-intl/server";
import { getCategoryPath, getCategoryDirectory, getCategoryDescendantIds, getCategoriesAndAttributes } from "@/lib/categories";
import { HERO_BANNER } from "@/lib/hero-banner";
import { getCategoryCollageImage } from "@/lib/category-collage";
import { getCarsLandingData, type CarsFilters } from "@/lib/cars-landing";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { TradeSignupPromo } from "@/components/trade-signup-promo";
import { FeaturedTradeSpot } from "@/components/featured-trade-spot";
import { TRADE_PROMO_ROOT_KEYS } from "@/lib/trade-links";
import { CategoryHero } from "@/components/category-hero";
import { CategoryQuickNav } from "@/components/category-quicknav";
import { CarsLanding } from "@/components/cars-landing";
import { idFromSlugSegments, breadcrumbSlugPath } from "@/lib/slug";

const CARS_TYPE_STABLE_KEYS = new Set([
  "cars-passenger-cars",
  "cars-electric-cars",
  "cars-classic-cars",
  "cars-convertibles",
  "cars-suvs-and-crossovers",
  "cars-vans-and-commercial-vehicles",
]);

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
  const [path, directory, { topLevelCategories }] = await Promise.all([
    getCategoryPath(id),
    getCategoryDirectory(id),
    getCategoriesAndAttributes(),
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
  const breadcrumbJsonLdScript = <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }} />;

  // This category's own photos, blended into one background in the homepage banner's style
  // (lib/category-collage.ts, scripts/gen-category-heroes.mjs); the homepage banner if a top-level
  // category has none yet.
  const heroBanner = getCategoryCollageImage(path[0]?.stableKey) ?? HERO_BANNER;

  if (directory.self.stableKey === "cars") {
    // One value per filter, except the ones that are lists on purpose (several fuel types...).
    const raw = await searchParams;
    const sp: typeof raw = { ...singleParams<typeof raw>(raw), fuelType: raw.fuelType, transmission: raw.transmission, condition: raw.condition };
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

  // Every other category: the same search layout as the department pages (components/search/
  // browse-view.tsx), with this category's place in the tree on the left.
  const sp = singleParams<BrowseParams>(await searchParams);
  const [counts, tDept, descendantIds] = await Promise.all([getActiveCategoryCounts(), getTranslations("Departments"), getCategoryDescendantIds(id)]);
  const countLabel = (n: number) => departmentCountLabel(n, (c) => tDept("adsCount", { count: c }));
  const childTotals = await Promise.all(
    directory.children.map(async (child) => (await getCategoryDescendantIds(child.id)).reduce((sum, x) => sum + (counts[x] ?? 0), 0)),
  );
  const base = `/categories/${slug.join("/")}`;
  // Services and miscellaneous pages invite tradespeople to list their service for free (lib/trade-links.ts).
  const showTradePromo = TRADE_PROMO_ROOT_KEYS.has(path[0]?.stableKey ?? "");
  const parent = path.length > 1 ? path[path.length - 2] : null;
  const tree = (
    <nav aria-label={categoryName} className="rounded-xl border bg-card p-3 text-sm">
      {parent && (
        <Link
          href={`/categories/${breadcrumbSlugPath(path.slice(0, -2), parent.name, parent.id)}`}
          className="mb-1 flex items-center gap-1 text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-3.5" />
          {parent.name}
        </Link>
      )}
      <p className="mb-1 px-2 font-semibold text-[#046637]">{categoryName}</p>
      {directory.children.length > 0 && (
        <ul className="flex flex-col">
          {directory.children.map((child, i) => (
            <li key={child.id}>
              <Link
                href={`/categories/${breadcrumbSlugPath(breadcrumbPath, child.name, child.id)}`}
                className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-foreground/85 hover:bg-brand-green/10"
              >
                <span>
                  {child.name}
                  {countLabel(childTotals[i]) && <span className="ml-1 text-xs text-muted-foreground">| {childTotals[i]}</span>}
                </span>
                {child.children.length > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );

  return (
    <>
      {breadcrumbJsonLdScript}
      <BrowseView
        basePath={base}
        sp={sp}
        heading={categoryName}
        breadcrumb={
          <>
            <Breadcrumbs path={breadcrumbPath} />
            {showTradePromo && <TradeSignupPromo currentId={id} />}
          </>
        }
        tree={tree}
        aboveLayout={showTradePromo ? <FeaturedTradeSpot categoryName={categoryName} scopeIds={descendantIds.filter((x) => counts[x])} /> : undefined}
        scopeIds={descendantIds.filter((x) => counts[x])}
        countryScopeIds={descendantIds.filter((x) => counts[x])}
        hiddenFields={{}}
      />
    </>
  );
}
