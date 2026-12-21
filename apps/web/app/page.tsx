import type { Metadata } from "next";
import { HeroBackdrop } from "@/components/hero-backdrop";
import Link from "next/link";
import { PackagePlus } from "lucide-react";
import { HomeTabs } from "@/components/home-tabs";
import { CountrySwitcher } from "@/components/country-switcher";
import { countryName, getCountriesWithAds, resolveSearchCountry } from "@/lib/search-country";
import { getLocale, getTranslations } from "next-intl/server";
import { getListingChips } from "@/lib/listing-chips";
import { unstable_cache } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getCategoriesAndAttributes, getCategoryDescendantIds } from "@/lib/categories";
import { getTextEmbedding } from "@/lib/embeddings";
import { HERO_LAST_COOKIE, HERO_ROTATION, pickHeroIndex } from "@/lib/hero-banner";
import { HeroSeen } from "@/components/hero-seen";
import { StorySection } from "@/components/story-section";
import { randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { slugPath } from "@/lib/slug";
import { ListingGrid } from "@/components/listing-grid";
import { DepartmentQuickNav } from "@/components/departments/department-quicknav";
import { DepartmentSidebar } from "@/components/departments/department-sidebar";
import { QuickTiles } from "@/components/departments/quick-tiles";
import { getDepartments, departmentCountLabel, iconSrc } from "@/lib/departments";
import { BuyerSellerLinks } from "@/components/buyer-seller-links";
import { SearchQueryInput } from "@/components/search-query-input";
import { SortSelect } from "@/components/sort-select";
import { saveSearch } from "@/app/my-account/saved-searches/actions";
import { geocodeSearchInput } from "@/lib/geocode";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { hasFilters, parseSearch, shouldParseSearch } from "@/lib/search-parse";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const SORT_OPTIONS = { newest: "newest", price_asc: "price_asc", price_desc: "price_desc" } as const;
const RADIUS_OPTIONS_KM = [5, 10, 25, 50, 100] as const;
const DEFAULT_RADIUS_KM = 25;
// Matches nothing -- used when a distance filter finds no listings in range, since PostgREST's
// in() with an empty list would otherwise be dropped rather than mean "none".
const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";
type SortOption = keyof typeof SORT_OPTIONS;
const PAGE_SIZE = 60;
// Real seeded stable_keys for the "condition" attribute (attribute_options table) -- not a fixed
// enum on the listings table itself (condition_code is a plain unconstrained varchar, set from
// whichever of these an attribute value resolved to at listing-creation time), so this list is
// kept in sync with the actual seeded options rather than invented.
const CONDITIONS = [
  { value: "new", label: "New" },
  { value: "as_new", label: "As new" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "for_parts", label: "For parts" },
];

const DEFAULT_VIEW_LISTING_SELECT =
  "id, title, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, published_at, description, condition_code, locations(city), profiles_public!listings_seller_id_fkey(account_type, verified), listing_media(storage_key, sort_order)";

// The exact, most-hit query on the site -- a fresh/logged-out visitor and every crawler land on
// this precise no-filter, page-1, newest-sort view. Caching it here is a real, live fix for the
// "homepage isn't cached, which will cost you at scale" finding, but a scoped, non-experimental
// one: it cuts the actual repeated database work (the count-exact listings query, plus the
// separately-run homepage-placement query) to once per revalidate window rather than once per
// request, which is where the real cost at scale actually lives. It does NOT achieve full
// HTTP/CDN-level page caching -- this page also reads searchParams and a per-request cookie-based
// profile for favorites/Save Search, both of which force Next's App Router to render the page
// itself dynamically regardless. The tool that closes that last gap is Partial Prerendering
// (a static shell + streamed dynamic "holes"), still an experimental Next.js flag as of this
// version -- deliberately not enabled site-wide for a real, already-working production app over an
// unproven feature; worth revisiting once it's stable. service-role client, not the per-request
// one, and no cookies/headers touched inside -- unstable_cache's own requirement (see
// lib/categories.ts's identical reasoning); this data (active listings) is public regardless of
// who's asking, the same trust boundary INSERT/UPDATE grants already rely on elsewhere.
const getDefaultHomeViewListings = unstable_cache(
  async () => {
    const supabase = createServiceClient();
    const [{ data: listings, count: totalCount }, { data: featuredListings }, { data: mostViewed }] = await Promise.all([
      supabase
        .from("listings")
        .select(DEFAULT_VIEW_LISTING_SELECT, { count: "exact" })
        .eq("status", "active")
        .order("published_at", { ascending: false })
        .range(0, PAGE_SIZE - 1),
      supabase
        .from("listings")
        .select(DEFAULT_VIEW_LISTING_SELECT)
        .eq("status", "active")
        .gt("homepage_featured_until", new Date().toISOString())
        .order("homepage_featured_until", { ascending: false })
        .limit(8),
      // "Most viewed" row at the top of the homepage (owner, 2026-12-20). view_count is the real
      // per-page-view counter (increment_listing_view_count). 40 fetched so 10 remain (two rows of 5) after
      // dropping ads already in the Featured row and ads without a photo (the first row visitors
      // see shouldn't have blank cards).
      supabase
        .from("listings")
        .select(DEFAULT_VIEW_LISTING_SELECT)
        .eq("status", "active")
        .gt("view_count", 0)
        .order("view_count", { ascending: false })
        .order("published_at", { ascending: false })
        .limit(40),
    ]);
    const featuredIds = new Set((featuredListings ?? []).map((l) => l.id));
    return {
      listings: listings ?? [],
      totalCount: totalCount ?? 0,
      featuredListings: featuredListings ?? [],
      mostViewedListings: (mostViewed ?? []).filter((l) => !featuredIds.has(l.id) && (l.listing_media?.length ?? 0) > 0).slice(0, 10),
    };
  },
  ["home-default-view-v4"],
  { revalidate: 60 },
);

// Deliberately no `alternates.languages` (hreflang) here -- this app switches locale via a cookie
// (i18n/request.ts), not a URL prefix, so every language renders at this exact same URL. hreflang
// exists to tell Google "these different URLs are translations of each other"; pointing several
// language tags at one identical URL isn't a lighter version of that, it's just wrong, so it's
// omitted rather than added for appearances. The real, load-bearing consequence -- worth knowing,
// not fixable from this file -- is that Googlebot never sends the locale cookie, so it only ever
// crawls and indexes the English (default-locale) rendering of every page; the fr/nl/ar/zh
// translations exist for signed-in users who set a preference, but aren't separately indexable or
// rankable in their own language's search results today. Fixing that for real means URL-based
// locales (e.g. /fr/...), which agents.md already documents as a deliberate, reasoned trade-off
// against a large restructuring -- not something to redo as a side effect of an SEO pass.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Home");
  const description = t("metaDescription");
  // The root layout's title.template ("%s | MarketitNow") only wraps NESTED child segments --
  // app/page.tsx shares the exact same "/" route as the root layout rather than being nested
  // under it, so it never goes through the template at all (confirmed live: every other page on
  // the site got the " | MarketitNow" suffix, the homepage alone didn't). Appended directly here
  // instead, so the homepage's <title> stays consistent with the rest of the site.
  const title = `${t("metaTitle")} | MarketitNow`;
  return {
    title,
    description,
    alternates: { canonical: "/" },
    openGraph: { title, description, url: "/", type: "website" },
    twitter: { card: "summary", title, description },
  };
}

// WebSite + SearchAction structured data -- the standard way to make a site eligible for Google's
// sitelinks search box (a search field right under the result on the SERP). Belongs on the
// homepage specifically per Google's own guidance, not repeated on every page.
const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "MarketitNow",
  url: "https://marketitnow.net",
  potentialAction: {
    "@type": "SearchAction",
    target: { "@type": "EntryPoint", urlTemplate: "https://marketitnow.net/?q={search_term_string}" },
    "query-input": "required name=search_term_string",
  },
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // One value per parameter, capped in length: "?q=a&q=b" arrives as an array (string methods on
  // it crashed the page), and an unbounded q was sent as-is to the paid embedding API.
  const sp = await searchParams;
  const one = (key: string, max = 200) => {
    const v = sp[key];
    const s = Array.isArray(v) ? v[0] : v;
    return s === undefined ? undefined : s.slice(0, max);
  };
  const [q, category, city, sortParam, pageParam, priceMin, priceMax, condition, nearParam, radius, from, exact, countryParam] = (
    ["q", "category", "city", "sort", "page", "priceMin", "priceMax", "condition", "near", "radius", "from", "exact", "country"] as const
  ).map((k) => one(k));

  // Plain-language search (lib/search-parse.ts): a sentence typed with no filters set becomes
  // filters (category, price, city, condition) plus the item keyword. "from" keeps what the buyer
  // typed, for the "We searched for" line and the related results; "exact" turns this off.
  if (q && !exact && !from && (!category || category === "all") && !city && !priceMin && !priceMax && !condition && !nearParam && shouldParseSearch(q)) {
    const ip = clientIpFromHeaders(await headers());
    if (await checkRateLimit(`search-parse:${ip}`, 60, 3600)) {
      const { topLevelCategories: tops } = await getCategoriesAndAttributes();
      const parsed = await parseSearch(q.trim(), tops.map((c) => ({ id: c.id, label: c.label })));
      if (hasFilters(parsed)) {
        const params = new URLSearchParams({ from: q.trim() });
        if (parsed.keywords) params.set("q", parsed.keywords);
        if (parsed.categoryId) params.set("category", parsed.categoryId);
        if (parsed.priceMin) params.set("priceMin", String(parsed.priceMin));
        if (parsed.priceMax) params.set("priceMax", String(parsed.priceMax));
        if (parsed.city) params.set("city", parsed.city);
        if (parsed.condition) params.set("condition", parsed.condition);
        if (countryParam) params.set("country", countryParam);
        redirect(`/?${params.toString()}`);
      }
    }
  }
  const near = nearParam?.trim() || undefined;
  const radiusKm = RADIUS_OPTIONS_KM.find((r) => r === Number(radius)) ?? DEFAULT_RADIUS_KM;
  // "All distances" in the search bar (owner, 2026-12-20): a postcode or town with no distance
  // limit, so nothing is filtered out by distance. The sidebar's Distance filter always sends a
  // radius; no radius at all keeps the old default of 25 km.
  const allDistances = radius === "all";
  const sort: SortOption = sortParam && sortParam in SORT_OPTIONS ? (sortParam as SortOption) : "newest";
  const page = Math.max(1, Number(pageParam) || 1);
  const supabase = await createClient();
  // Started now, awaited further down: the listing queries below don't depend on who is signed in
  // or on the category tree, so all three run in parallel instead of one after another. The no-op
  // catches only stop an early throw from leaving them unhandled; Promise.all still sees errors.
  const profilePromise = getCurrentUserAndProfileForRender();
  const categoriesPromise = getCategoriesAndAttributes();
  profilePromise.catch(() => {});
  categoriesPromise.catch(() => {});
  const t = await getTranslations("Home");
  // A different hero photo on every visit and refresh, never the one shown last (lib/hero-banner.ts).
  const lastHero = Number((await cookies()).get(HERO_LAST_COOKIE)?.value);
  const heroIndex = pickHeroIndex(Number.isInteger(lastHero) ? lastHero : null, (n) => randomInt(n));
  const hero = HERO_ROTATION[heroIndex];

  // The exact no-filter, page-1, newest-sort view a fresh/logged-out visitor and every crawler
  // land on -- see getDefaultHomeViewListings's own comment for what this trades off.
  // Price/condition used to be missing here, so filtering by price alone silently served the cached
  // unfiltered view.
  const isDefaultHomeView =
    !q && (!category || category === "all") && !city && !sortParam && page === 1 && !priceMin && !priceMax && !condition && !near && !countryParam;

  // Country for searches (lib/search-country.ts): the visitor's own country by default, switchable
  // to any country with ads or all countries. Not for the plain homepage (cached, everyone sees the
  // same), and not with a postcode/town search, where the place decides.
  const countriesWithAds = isDefaultHomeView ? [] : await getCountriesWithAds();
  const searchCountry = isDefaultHomeView || near ? null : resolveSearchCountry(countryParam, (await headers()).get("x-vercel-ip-country"), countriesWithAds);

  // Filtering by an embedded resource's column (locations.city) requires an inner join in
  // PostgREST's embed syntax — a plain left-embed silently ignores that filter.
  const listingSelect = city || searchCountry
    ? "id, title, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, published_at, description, condition_code, locations!inner(city, country_code), profiles_public!listings_seller_id_fkey(account_type, verified), listing_media(storage_key, sort_order)"
    : "id, title, price_minor, currency_code, price_type, is_reserved, pickup_available, delivery_available, published_at, description, condition_code, locations(city), profiles_public!listings_seller_id_fkey(account_type, verified), listing_media(storage_key, sort_order)";

  // Needed by the non-default query branch below AND the semantic-search block further down --
  // hoisted above both so it's computed exactly once regardless of which path runs. A no-op
  // (null, no DB call) on the default view, where category is always empty anyway.
  const categoryIds = category && category !== "all" ? await getCategoryDescendantIds(category) : null;

  let listings: NonNullable<Awaited<ReturnType<typeof getDefaultHomeViewListings>>["listings"]>;
  let totalCount: number;
  let featuredListings: typeof listings;
  let mostViewedListings: typeof listings = [];

  let nearNotFound = false;
  if (isDefaultHomeView) {
    const cached = await getDefaultHomeViewListings();
    listings = cached.listings;
    totalCount = cached.totalCount;
    featuredListings = cached.featuredListings;
    mostViewedListings = cached.mostViewedListings;
  } else {
    // "exact" count with head:false still returns the full row payload -- this is the one query
    // whose real total the results heading (and pagination) needs, so it's worth the (small,
    // already-filtered) extra cost rather than leaving a silent cutoff with no indication more exist.
    let query = supabase
      .from("listings")
      .select(listingSelect, { count: "exact" })
      .eq("status", "active")
      // nullsFirst: false keeps swap / see-description / price-on-request listings (no amount) at the
      // end of a price sort instead of topping "price: high to low".
      .order(sort === "price_asc" || sort === "price_desc" ? "price_minor" : "published_at", { ascending: sort === "price_asc", nullsFirst: false })
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

    if (categoryIds) {
      // Match the category itself and every descendant — a listing tagged under a leaf like "Cars >
      // Passenger cars" should still show up when filtering by the top-level "Cars".
      query = query.in("category_id", categoryIds);
    }
    if (city) query = query.ilike("locations.city", city);
    if (searchCountry) query = query.eq("locations.country_code", searchCountry);
    if (q) {
      // Characters that mean something in PostgREST's .or() filter syntax (commas, brackets, quotes,
      // backslash) or are wildcards (% and *) are removed, so a query can only ever be a search term.
      const term = q.replace(/[,()"\\%*]/g, " ").trim();
      query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
    }
    const priceMinMinor = priceMin ? Math.round(Number(priceMin) * 100) : null;
    const priceMaxMinor = priceMax ? Math.round(Number(priceMax) * 100) : null;
    if (priceMinMinor != null && Number.isFinite(priceMinMinor)) query = query.gte("price_minor", priceMinMinor);
    if (priceMaxMinor != null && Number.isFinite(priceMaxMinor)) query = query.lte("price_minor", priceMaxMinor);
    if (condition) query = query.eq("condition_code", condition);
    // Distance ("within 25 km of 1012AB"): geocode what the buyer typed, then keep only listings
    // whose location is in range (listing_ids_within, 20260101009400). If the place can't be
    // found, the filter is skipped and the results say so, rather than showing nothing.
    if (near && !allDistances) {
      const point = await geocodeSearchInput(near);
      if (point) {
        const { data: inRange } = await supabase.rpc("listing_ids_within", { p_lat: point.lat, p_lng: point.lng, p_km: radiusKm });
        const ids = (inRange ?? []).map((r) => r.id);
        query = query.in("id", ids.length ? ids : [NO_MATCH_ID]);
      } else {
        nearNotFound = true;
      }
    }

    const { data, count } = await query;
    listings = data ?? [];
    totalCount = count ?? 0;
    featuredListings = [];
  }

  const [{ categoryOptions, topLevelCategories }, { profile }, departmentList, tDept] = await Promise.all([
    categoriesPromise,
    profilePromise,
    getDepartments(),
    getTranslations("Departments"),
  ]);
  const countLabel = (count: number) => departmentCountLabel(count, (n) => tDept("adsCount", { count: n }));
  const sidebarDepartments = departmentList.map((d) => ({
    key: d.key,
    name: tDept(d.key),
    href: d.href,
    countLabel: countLabel(d.count),
    icon: iconSrc(d.icon),
    // Each entry opens the department search page filtered to it (third level opens on the left).
    links: d.links.map((l) => ({ name: l.name, href: `${d.href}?sub=${l.id}`, countLabel: countLabel(l.count), icon: iconSrc(l.icon), hasSubs: l.hasSubs })),
    seeAllLabel: tDept("seeAll", { name: tDept(d.key) }),
  }));
  const { data: favorites } = profile
    ? await supabase.from("favorites").select("listing_id").eq("profile_id", profile.id)
    : { data: [] as { listing_id: string }[] | null };
  const favoritedIds = new Set((favorites ?? []).map((f) => f.listing_id));
  const selectedCategory = categoryOptions.find((c) => c.id === category);
  const servicesCategory = topLevelCategories.find((c) => c.stableKey === "services-trades");
  const toysCategory = topLevelCategories.find((c) => c.stableKey === "children-babies");
  const servicesHref = servicesCategory ? `/categories/${slugPath(servicesCategory.label, servicesCategory.id)}` : null;
  const toysHref = toysCategory ? `/categories/${slugPath(toysCategory.label, toysCategory.id)}` : null;

  // Semantic search: surfaces listings that mean the same thing as the query without sharing its
  // exact words (e.g. "phone" -> "smartphone"/"iPhone" listings) as a "related" tier below the
  // keyword matches above, rather than replacing them — a plain substring match on an exact brand
  // or model name is still the more precise result and should stay first. Skipped entirely (no
  // fabricated "related" section) whenever there's no query, or the embedding call fails/isn't
  // configured -- see lib/embeddings.ts's own best-effort design.
  let relatedListings: NonNullable<typeof listings> = [];
  if (q) {
    const matchedIds = new Set((listings ?? []).map((l) => l.id));
    // The buyer's own sentence, when it was turned into filters: closer to what they meant.
    // Paid API: per visitor IP, so a bot paging through searches can't run up the bill. Over the
    // limit the keyword results still show, just without the "related" tier.
    const embedding = (await checkRateLimit(`search-embed:${clientIpFromHeaders(await headers())}`, 120, 3600))
      ? await getTextEmbedding(from || q)
      : null;
    if (embedding) {
      const { data: matches } = await supabase.rpc("match_listings_by_embedding", {
        query_embedding: embedding as unknown as string,
        filter_category_ids: categoryIds,
        filter_city: city || null,
        match_count: 30,
      });
      const relatedIds = (matches ?? []).map((m) => m.id).filter((id) => !matchedIds.has(id));
      if (relatedIds.length > 0) {
        let relatedQuery = supabase.from("listings").select(listingSelect).in("id", relatedIds);
        // Same country as the main results (lib/search-country.ts).
        if (searchCountry) relatedQuery = relatedQuery.eq("locations.country_code", searchCountry);
        const { data: relatedRows } = await relatedQuery;
        const rankById = new Map((matches ?? []).map((m, i) => [m.id, i]));
        relatedListings = [...(relatedRows ?? [])].sort((a, b) => (rankById.get(a.id) ?? 0) - (rankById.get(b.id) ?? 0));
      }
    }
  }

  // Detail chips ("120 m²", brand, year...) on every card, fetched once for all three lists.
  const chipIds = [...new Set([...mostViewedListings, ...featuredListings, ...(listings ?? []), ...relatedListings].map((l) => l.id))];
  const locale = await getLocale();
  const chips = await getListingChips(supabase, chipIds, locale, (n) => tDept("chipBedrooms", { count: n }));
  const withChips = <T extends { id: string }>(list: T[]) => list.map((l) => ({ ...l, chips: chips.get(l.id) ?? [] }));

  return (
    <div className="flex flex-1 flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }} />
      {/* Search hero */}
      <div
        // No border-b -- the photo already fades out at the bottom (components/hero-backdrop.tsx),
        // and a 1px border under it drew a hard cut line right where it should dissolve.
        className="relative isolate overflow-hidden"
      >
        <HeroBackdrop src={hero.src} mobileSrc={hero.mobileSrc} />
        <HeroSeen index={heroIndex} />
        <div className="hero-enter relative mx-auto flex max-w-[1600px] flex-col gap-3 px-4 py-4 sm:gap-5 sm:px-6 sm:py-7 lg:px-8">
          {/* This was previously just the search form below with no headline or CTA at all --
              anyone landing here (an ad click, a shared link, organic search) saw a functional
              search bar and nothing telling them MarketitNow is also where they'd sell. Solid brand
              color, not a gradient/glow -- restrained enough to still read as a trustworthy
              classifieds marketplace, not a SaaS landing page. The real-photo collage behind it
              (components/hero-backdrop.tsx) is the actual differentiator from a
              plain header band. */}
          {/* Hidden during a search, so the results start right under the search bar (owner,
              2026-12-20); the page keeps its h1 for screen readers. */}
          <div className={isDefaultHomeView ? "flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center sm:gap-4" : "sr-only"}>
            <div>
              <h1 className="hero-text-halo text-brand-gold text-balance text-[1.75rem] leading-tight font-extrabold tracking-tight sm:text-4xl">
                {t("heroHeadline")}
              </h1>
              <p className="hero-text-halo mt-1.5 max-w-3xl text-sm font-medium text-pretty text-[#046637] sm:text-lg">{t("heroSubtext")}</p>
            </div>
            {/* No whitespace-nowrap/shrink-0 safety valve previously -- a long translated CTA
                (French "Publier une annonce gratuite") on a narrow phone had nowhere to go but
                past the container edge, causing horizontal page scroll. max-w-full plus letting
                the text wrap if it truly has to is a much smaller cosmetic cost than that. */}
            {/* Not rendered during a search: the headline area is screen-reader-only then, and a
                focusable button nobody can see would trap keyboard users. */}
            {isDefaultHomeView && (
              <Link href="/listings/new" className={buttonVariants({ size: "lg", className: "max-w-full gap-1.5" })}>
                <PackagePlus className="size-4 shrink-0" />
                {t("heroCta")}
              </Link>
            )}
          </div>

          {/* Phones: one row (search + button). Category and city are on larger screens only; on a
              phone the category icons below and plain-language search ("chair in Douala") cover them. */}
          <form className="flex flex-row items-center gap-2 rounded-xl border bg-background p-2 shadow-sm">
            <SearchQueryInput name="q" placeholder={t("searchPlaceholder")} defaultValue={q} />
            {/* items (plain data, not a render function) is required here because this Select is
                rendered from a Server Component — a function child can't cross that boundary.
                Top-level categories only (~36), not the full categoryOptions taxonomy (~2,630
                subcategories) -- that full list was getting embedded into every homepage response
                regardless of whether the dropdown was ever opened (a Client Component's props are
                serialized into the page's own initial payload), confirmed live as the dominant
                contributor to a ~1MB homepage response. Subcategory-level filtering still works
                the same as always, just from a category's own page (/categories/[...slug]), not
                from this one quick dropdown -- nothing on the site ever links to this homepage
                with a subcategory id in the URL, confirmed by search, so nothing regresses. */}
            <Select
              name="category"
              defaultValue={category ?? "all"}
              items={[{ value: "all", label: t("allCategories") }, ...topLevelCategories.map((c) => ({ value: c.id, label: c.label }))]}
            >
              <SelectTrigger aria-label={t("categoryLabel")} className="hidden border-0 shadow-none sm:flex sm:w-56">
                <SelectValue placeholder={t("allCategories")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("allCategories")}</SelectItem>
                {topLevelCategories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* Postcode (or town) + distance, like the sidebar's Distance filter (owner, 2026-12-20).
                Works for Dutch postcodes (PDOK) and any town or postcode elsewhere (OpenStreetMap). */}
            {city && <input type="hidden" name="city" value={city} />}
            {countryParam && <input type="hidden" name="country" value={countryParam} />}
            <Input type="text" name="near" placeholder={t("postcode")} defaultValue={near} aria-label={t("postcode")} className="hidden border-0 shadow-none sm:block sm:w-40" />
            <Select
              name="radius"
              defaultValue={near && !allDistances ? String(radiusKm) : "all"}
              items={[{ value: "all", label: t("allDistances") }, ...RADIUS_OPTIONS_KM.map((km) => ({ value: String(km), label: t("withinKm", { km }) }))]}
            >
              <SelectTrigger aria-label={t("distanceLabel")} className="hidden border-0 shadow-none sm:flex sm:w-44" data-testid="hero-radius">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("allDistances")}</SelectItem>
                {RADIUS_OPTIONS_KM.map((km) => (
                  <SelectItem key={km} value={String(km)}>
                    {t("withinKm", { km })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" className="sm:px-6 transition-transform duration-150 hover:-translate-y-0.5">{t("search")}</Button>
          </form>

          <DepartmentQuickNav className="md:hidden" departments={sidebarDepartments} autoScroll />
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1600px] flex-1 gap-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Sidebar */}
        <aside className="hidden w-64 shrink-0 md:block">
          {category && category !== "all" && (
            <Link href="/" className="mb-2 block rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-brand-green/10 hover:text-foreground">
              ← {t("allCategories")}
            </Link>
          )}
          <DepartmentSidebar departments={sidebarDepartments} heading={t("categories")} />

          {/* Previously the only filters on this page were category (in the hero form above) and a
              free-text city -- no price range or condition, despite condition_code already being
              stored on every listing. A plain GET form: submitting resets to page 1 (a new filter
              set makes any existing page number meaningless) while q/category/city/sort survive
              as hidden inputs so this doesn't clobber whatever's already applied. */}
          <form className="mt-6 flex flex-col gap-4 border-t pt-4 text-sm">
            {q && <input type="hidden" name="q" value={q} />}
            {category && <input type="hidden" name="category" value={category} />}
            {city && <input type="hidden" name="city" value={city} />}
            {countryParam && <input type="hidden" name="country" value={countryParam} />}
            {sort !== "newest" && <input type="hidden" name="sort" value={sort} />}
            <div>
              <p className="mb-2 font-semibold">Distance</p>
              <div className="flex flex-col gap-2">
                <Input type="text" name="near" placeholder="Postcode or town" defaultValue={near} className="h-8" />
                {/* The site's own select (Base UI), not a raw <select>. items is plain data so it
                    can cross the Server Component boundary, same as the category select above. */}
                <Select name="radius" defaultValue={String(radiusKm)} items={RADIUS_OPTIONS_KM.map((km) => ({ value: String(km), label: `Within ${km} km` }))}>
                  <SelectTrigger aria-label={t("distanceLabel")} className="h-8 w-full text-sm" data-testid="radius-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RADIUS_OPTIONS_KM.map((km) => (
                      <SelectItem key={km} value={String(km)}>
                        Within {km} km
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <p className="mb-2 font-semibold">Price</p>
              <div className="flex items-center gap-2">
                <Input type="number" name="priceMin" placeholder="Min" min="0" defaultValue={priceMin} className="h-8" />
                <span className="text-muted-foreground">–</span>
                <Input type="number" name="priceMax" placeholder="Max" min="0" defaultValue={priceMax} className="h-8" />
              </div>
            </div>
            <div>
              <p className="mb-2 font-semibold">Condition</p>
              <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2 text-muted-foreground">
                  <input type="radio" name="condition" value="" defaultChecked={!condition} className="accent-primary" />
                  Any
                </label>
                {CONDITIONS.map((c) => (
                  <label key={c.value} className="flex items-center gap-2 text-muted-foreground">
                    <input type="radio" name="condition" value={c.value} defaultChecked={condition === c.value} className="accent-primary" />
                    {c.label}
                  </label>
                ))}
              </div>
            </div>
            <Button type="submit" size="sm" variant="outline">Apply filters</Button>
          </form>

          <BuyerSellerLinks servicesHref={servicesHref} toysHref={toysHref} />
        </aside>

        {/* Results */}
        <div className="min-w-0 flex-1">
          {/* Most viewed and Featured as tabs at the top of the results column, 5 columns by two rows
              of tiles, so the categories sidebar starts right under the search bar (owner, 2026-12-20). */}
          {/* The four shortcut tiles (Sell now, How to sell, How to buy, Safety tips) sit at the top
              of the results column, above the Most viewed tabs (owner, 2026-12-20). */}
          {!q && !selectedCategory && <QuickTiles />}
          <HomeTabs
            tabs={[
              ...(mostViewedListings.length
                ? [{ value: "most-viewed", label: t("mostViewed"), content: <ListingGrid layout="tiles" listings={withChips(mostViewedListings)} favoritedIds={favoritedIds} signedIn={!!profile} /> }]
                : []),
              ...(featuredListings.length
                ? [{ value: "featured", label: t("featuredListings"), content: <ListingGrid layout="tiles" listings={withChips(featuredListings)} favoritedIds={favoritedIds} signedIn={!!profile} /> }]
                : []),
            ]}
          />
          <div id="recent" className="mb-5 flex scroll-mt-20 flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div>
              {/* h2, not h1 -- the hero above already carries the page's one h1 (t("heroHeadline")). */}
              <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
                <span aria-hidden className="h-6 w-1 shrink-0 rounded-full bg-[#008200]" />
                {selectedCategory ? selectedCategory.label : q ? t("resultsFor", { q }) : t("recentListings")}
              </h2>
              {!isDefaultHomeView && !near && countriesWithAds.length > 1 && (
                <div className="mt-2">
                  <CountrySwitcher
                    current={searchCountry}
                    label={t("countryLabel")}
                    allLabel={t("allCountries")}
                    options={countriesWithAds.map((code) => ({ code, name: countryName(code, locale) })).sort((a, b) => a.name.localeCompare(b.name, locale))}
                  />
                </div>
              )}
              {from && (
                <p className="mt-1 text-sm text-muted-foreground" data-testid="search-understood">
                  {t("aiUnderstood", {
                    summary: [
                      q,
                      selectedCategory?.label,
                      priceMin && priceMax
                        ? t("aiBetween", { min: Number(priceMin).toLocaleString(), max: Number(priceMax).toLocaleString() })
                        : priceMax
                          ? t("aiUnder", { price: Number(priceMax).toLocaleString() })
                          : priceMin
                            ? t("aiFrom", { price: Number(priceMin).toLocaleString() })
                            : null,
                      city,
                      condition ? CONDITIONS.find((c) => c.value === condition)?.label : null,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  })}{" "}
                  <Link href={`/?${new URLSearchParams({ q: from, exact: "1" }).toString()}`} className="font-medium text-brand-green underline-offset-2 hover:underline">
                    {t("aiExact", { q: from })}
                  </Link>
                </p>
              )}
              {nearNotFound && (
                <p className="mt-1 text-sm text-muted-foreground">Couldn&apos;t find &ldquo;{near}&rdquo; — showing results from everywhere.</p>
              )}
              {near && !nearNotFound && !allDistances && <p className="mt-1 text-sm text-muted-foreground">{t("withinKmOf", { km: radiusKm, place: near })}</p>}
              {/* Hidden per explicit request while the site's real inventory is still small -- a
                  low count reads as "this marketplace is empty" rather than as a helpful stat.
                  totalCount itself is untouched (still a real exact-count query, not a guess) so
                  this is a one-line change to bring back once there's enough real inventory that
                  showing it helps rather than hurts. */}
            </div>
            <div className="flex items-center gap-3">
              <SortSelect sort={sort} />
              {profile && (q || (category && category !== "all") || city || priceMin || priceMax || condition || near) && (
                <form action={saveSearch}>
                  {q && <input type="hidden" name="q" value={q} />}
                  {category && <input type="hidden" name="category" value={category} />}
                  {city && <input type="hidden" name="city" value={city} />}
            {countryParam && <input type="hidden" name="country" value={countryParam} />}
                  {priceMin && <input type="hidden" name="priceMin" value={priceMin} />}
                  {priceMax && <input type="hidden" name="priceMax" value={priceMax} />}
                  {condition && <input type="hidden" name="condition" value={condition} />}
                  {near && <input type="hidden" name="near" value={near} />}
                  {near && <input type="hidden" name="radius" value={allDistances ? "all" : radiusKm} />}
                  <input type="hidden" name="returnTo" value="/" />
                  <Button type="submit" variant="outline" size="sm" className="transition-transform duration-150 hover:-translate-y-0.5">{t("saveSearch")}</Button>
                </form>
              )}
              {/* Previously only shown for a category filter -- a text or city search with no
                  category had no way back to the unfiltered feed except editing the URL. */}
              {(q || (category && category !== "all") || city) && (
                <Link href="/" className="text-sm text-muted-foreground transition-colors hover:text-primary-ink hover:underline">
                  {t("clearFilter")}
                </Link>
              )}
            </div>
          </div>

          {!listings?.length && searchCountry && (q || selectedCategory) && (
            <p className="mb-6 rounded-lg border border-dashed p-4 text-sm text-muted-foreground" data-testid="no-results-in-country">
              {t("noResultsInCountry", { country: countryName(searchCountry, locale) })}{" "}
              <Link href={`/?${new URLSearchParams({ ...(q ? { q } : {}), ...(category ? { category } : {}), country: "all" }).toString()}`} className="font-medium text-primary-ink underline underline-offset-4">
                {t("showAllCountries")}
              </Link>
            </p>
          )}

          <ListingGrid layout="roomy" listings={withChips(listings ?? [])} favoritedIds={favoritedIds} signedIn={!!profile} />

          {relatedListings.length > 0 && (
            <div className="mt-8">
              <h2 className="mb-4 border-b pb-4 text-sm font-semibold text-muted-foreground">{t("relatedToYourSearch")}</h2>
              <ListingGrid layout="roomy" listings={withChips(relatedListings)} favoritedIds={favoritedIds} signedIn={!!profile} />
            </div>
          )}


          {!listings?.length && !relatedListings.length && !searchCountry && (
            <div className="mt-8 flex flex-col items-center gap-2 rounded-xl border border-dashed py-12 text-center">
              <p className="text-muted-foreground">{t("noListingsYet")}</p>
              <Link href="/listings/new" className="font-medium text-primary-ink underline underline-offset-4 hover:no-underline">
                {t("beTheFirst")}
              </Link>
            </div>
          )}

          {/* Real pagination, not a silent 90-item cutoff -- pageHref preserves every other active
              param (q/category/city/sort/price/condition) so paging never resets a filter. */}
          {totalCount != null && totalCount > PAGE_SIZE && (
            <nav className="mt-8 flex items-center justify-center gap-2" aria-label={t("pagination")}>
              {(() => {
                const totalPages = Math.ceil(totalCount / PAGE_SIZE);
                const pageHref = (p: number) => {
                  const params = new URLSearchParams();
                  if (q) params.set("q", q);
                  if (category) params.set("category", category);
                  if (city) params.set("city", city);
                  if (sort !== "newest") params.set("sort", sort);
                  if (priceMin) params.set("priceMin", priceMin);
                  if (priceMax) params.set("priceMax", priceMax);
                  if (condition) params.set("condition", condition);
                  if (p > 1) params.set("page", String(p));
                  const qs = params.toString();
                  return qs ? `/?${qs}` : "/";
                };
                // A compact window around the current page rather than every page number -- with
                // up to hundreds of pages possible at PAGE_SIZE=60, listing every one would be its
                // own usability problem.
                const windowStart = Math.max(1, page - 2);
                const windowEnd = Math.min(totalPages, page + 2);
                const pages = Array.from({ length: windowEnd - windowStart + 1 }, (_, i) => windowStart + i);
                return (
                  <>
                    <Link
                      href={pageHref(page - 1)}
                      aria-disabled={page <= 1}
                      className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-brand-green/10"}`}
                    >
                      Previous
                    </Link>
                    {windowStart > 1 && <span className="px-1 text-sm text-muted-foreground">…</span>}
                    {pages.map((p) => (
                      <Link
                        key={p}
                        href={pageHref(p)}
                        className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${p === page ? "border-primary bg-primary/10 font-semibold text-primary-ink" : "hover:bg-brand-green/10"}`}
                      >
                        {p}
                      </Link>
                    ))}
                    {windowEnd < totalPages && <span className="px-1 text-sm text-muted-foreground">…</span>}
                    <Link
                      href={pageHref(page + 1)}
                      aria-disabled={page >= totalPages}
                      className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-brand-green/10"}`}
                    >
                      Next
                    </Link>
                  </>
                );
              })()}
            </nav>
          )}
        </div>
      </div>

      {isDefaultHomeView && <StorySection />}
    </div>
  );
}
