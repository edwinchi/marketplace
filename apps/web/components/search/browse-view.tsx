import type { ReactNode } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { departmentCountLabel } from "@/lib/departments";
import { ANCHOR_COUNTRIES, getCountryName } from "@/lib/countries";
import { BROWSE_CONDITIONS, browseHref, type BrowseParams } from "@/lib/browse";
import { getBrandOptions, getListingChips } from "@/lib/listing-chips";
import { ListingGrid } from "@/components/listing-grid";
import { ListingList } from "@/components/listing-list";
import { ParamSelect } from "@/components/param-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";

const PAGE_SIZE = 40;
// Matches nothing: PostgREST drops an empty in() filter instead of matching no rows.
const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";
const SORTS = ["newest", "price_asc", "price_desc"] as const;
const TIMES = { any: 0, "24h": 1, "7d": 7, "30d": 30 } as const;

// The search part shared by department pages and category pages: filters (location, price,
// verified sellers, condition) under the page's own category tree on the left, and the ads with
// sort, time, grid/list and pages on the right. The caller decides the scope (scopeIds), the tree
// and the breadcrumb.
export async function BrowseView({
  basePath,
  sp,
  heading,
  breadcrumb,
  tree,
  scopeIds,
  countryScopeIds,
  hiddenFields,
  types,
  selectedTypeId,
  aboveLayout,
}: {
  basePath: string;
  sp: BrowseParams;
  heading: string;
  breadcrumb: ReactNode;
  tree: ReactNode;
  scopeIds: string[];
  // Categories whose ads decide which countries the Location filter offers (usually the page's
  // whole department or category, not just the current selection).
  countryScopeIds: string[];
  // Selection params (sub, sub2, type) the filter form must keep.
  hiddenFields: Record<string, string>;
  types?: { id: string; name: string }[];
  selectedTypeId?: string;
  aboveLayout?: ReactNode;
}) {
  const [t, tCat, { profile }, locale] = await Promise.all([getTranslations("Departments"), getTranslations("Categories"), getCurrentUserAndProfileForRender(), getLocale()]);
  const countLabel = (n: number) => departmentCountLabel(n, (c) => t("adsCount", { count: c }));

  const sort = (SORTS as readonly string[]).includes(sp.sort ?? "") ? (sp.sort as (typeof SORTS)[number]) : "newest";
  const time: keyof typeof TIMES = sp.time && sp.time in TIMES ? (sp.time as keyof typeof TIMES) : "any";
  const view = sp.view === "list" ? "list" : "grid";
  const page = Math.max(1, Number(sp.page) || 1);
  const country = ANCHOR_COUNTRIES.some((c) => c.code === sp.country) ? sp.country! : "";
  const city = (sp.city ?? "").trim();
  const verifiedOnly = sp.verified === "1";
  const condition = (BROWSE_CONDITIONS as readonly string[]).includes(sp.condition ?? "") ? sp.condition! : "";
  const priceMin = Number(sp.priceMin);
  const priceMax = Number(sp.priceMax);

  const supabase = await createClient();
  // Brands in the current selection (before the other filters), and the ads of the chosen one.
  const brands = await getBrandOptions(supabase, scopeIds, locale);
  const brandKey = (sp.brand ?? "").trim().toLowerCase();
  const chosenBrand = brands.find((b) => b.key === brandKey);
  const brand = chosenBrand?.key ?? "";
  const brandListingIds = brandKey ? (chosenBrand?.listingIds ?? []) : null;
  const locationJoin = country || city ? "locations!inner(city, country_code)" : "locations(city, country_code)";
  const sellerJoin = verifiedOnly
    ? "profiles_public!listings_seller_id_fkey!inner(display_name, username, account_type, email_verified)"
    : "profiles_public!listings_seller_id_fkey(display_name, username, account_type, email_verified)";
  let query = supabase
    .from("listings")
    .select(
      `id, title, description, price_minor, currency_code, price_type, is_reserved, condition_code, pickup_available, delivery_available, published_at, boost_rank, ${locationJoin}, ${sellerJoin}, listing_media(storage_key, sort_order)`,
      { count: "exact" },
    )
    .eq("status", "active")
    .in("category_id", scopeIds.length ? scopeIds : [NO_MATCH_ID]);
  if (country) query = query.eq("locations.country_code", country);
  if (city) query = query.ilike("locations.city", `%${city.replaceAll("%", "")}%`);
  if (verifiedOnly) query = query.eq("profiles_public.email_verified", true);
  if (condition) query = query.eq("condition_code", condition);
  if (brandListingIds) query = query.in("id", brandListingIds.length ? brandListingIds : [NO_MATCH_ID]);
  if (Number.isFinite(priceMin) && priceMin > 0) query = query.gte("price_minor", Math.round(priceMin * 100));
  if (Number.isFinite(priceMax) && priceMax > 0) query = query.lte("price_minor", Math.round(priceMax * 100));
  // An async Server Component renders once per request, so reading the clock here can't give
  // results that differ between renders (the case this lint rule guards against).
  // eslint-disable-next-line react-hooks/purity
  if (TIMES[time]) query = query.gte("published_at", new Date(Date.now() - TIMES[time] * 86_400_000).toISOString());
  query =
    sort === "newest"
      ? query.order("boost_rank", { ascending: false }).order("published_at", { ascending: false })
      : query.order("price_minor", { ascending: sort === "price_asc", nullsFirst: false });
  query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  const [{ data: rawListings, count, error }, { data: favorites }, { data: countryRows }] = await Promise.all([
    query,
    profile ? supabase.from("favorites").select("listing_id").eq("profile_id", profile.id) : Promise.resolve({ data: [] as { listing_id: string }[] }),
    countryScopeIds.length
      ? supabase.from("listings").select("locations(country_code)").eq("status", "active").in("category_id", countryScopeIds).limit(1000)
      : Promise.resolve({ data: [] as { locations: { country_code: string } | null }[] }),
  ]);
  if (error) console.error("Search listings query failed:", error);
  // Detail chips on each card ("120 m²", "3 bedrooms", brand, year...), like the reference cards.
  const chips = await getListingChips(supabase, (rawListings ?? []).map((l) => l.id), locale, (n) => t("chipBedrooms", { count: n }));
  const listings = (rawListings ?? []).map((l) => ({ ...l, chips: chips.get(l.id) ?? [] }));
  const favoritedIds = new Set((favorites ?? []).map((f) => f.listing_id));
  const countries = [
    ...new Set(
      (countryRows ?? [])
        .map((r) => (Array.isArray(r.locations) ? r.locations[0] : r.locations)?.country_code)
        .filter((c): c is string => !!c),
    ),
  ].sort((a, b) => getCountryName(a).localeCompare(getCountryName(b)));
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (changes: Parameters<typeof browseHref>[2]) => browseHref(basePath, sp, changes);

  const title = country ? t("inCountry", { name: heading, country: getCountryName(country) }) : heading;
  const filtersActive = !!(country || city || verifiedOnly || condition || brandKey || sp.priceMin || sp.priceMax);
  const BRANDS_SHOWN = 8;
  const brandRadio = (b: { key: string; label: string; count: number }) => (
    <label key={b.key} className="flex items-center gap-2">
      <input type="radio" name="brand" value={b.key} defaultChecked={brand === b.key} className="accent-[#1a7f45]" />
      <span className="truncate">{b.label}</span>
      {countLabel(b.count) && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{b.count}</span>}
    </label>
  );
  const selectedType = types?.find((ty) => ty.id === selectedTypeId);

  const filters = (
    <form method="get" action={basePath} className="flex flex-col gap-3">
      {Object.entries(hiddenFields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {sort !== "newest" && <input type="hidden" name="sort" value={sort} />}
      {time !== "any" && <input type="hidden" name="time" value={time} />}
      {view === "list" && <input type="hidden" name="view" value="list" />}

      <section className="rounded-xl border bg-card p-3">
        <h3 className="mb-2 text-sm font-semibold">{t("location")}</h3>
        <Select name="country" defaultValue={country || "all"} items={[{ value: "all", label: t("allCountries") }, ...countries.map((c) => ({ value: c, label: getCountryName(c) }))]}>
          <SelectTrigger aria-label={t("country")} className="mb-2 w-full bg-background">
            <SelectValue placeholder={t("allCountries")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allCountries")}</SelectItem>
            {countries.map((c) => (
              <SelectItem key={c} value={c}>
                {getCountryName(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input name="city" defaultValue={city} placeholder={t("cityPlaceholder")} aria-label={t("city")} className="h-8" />
      </section>

      <section className="rounded-xl border bg-card p-3">
        <h3 className="mb-2 text-sm font-semibold">{t("price")}</h3>
        <div className="flex items-center gap-2">
          <Input type="number" name="priceMin" min="0" defaultValue={sp.priceMin} placeholder={t("min")} aria-label={t("min")} className="h-8" />
          <span className="text-muted-foreground">–</span>
          <Input type="number" name="priceMax" min="0" defaultValue={sp.priceMax} placeholder={t("max")} aria-label={t("max")} className="h-8" />
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">{t("priceNote")}</p>
      </section>

      {brands.length > 0 && (
        <section className="rounded-xl border bg-card p-3">
          <h3 className="mb-2 text-sm font-semibold">{t("brand")}</h3>
          <div className="flex flex-col gap-1.5 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="brand" value="" defaultChecked={!brand} className="accent-[#1a7f45]" />
              {t("brandAll")}
            </label>
            {brands.slice(0, BRANDS_SHOWN).map(brandRadio)}
            {brands.length > BRANDS_SHOWN && (
              <details>
                <summary className="cursor-pointer text-sm font-medium text-primary-ink">{t("showAllBrands", { count: brands.length })}</summary>
                <div className="mt-1.5 flex flex-col gap-1.5">{brands.slice(BRANDS_SHOWN).map(brandRadio)}</div>
              </details>
            )}
          </div>
        </section>
      )}

      <section className="rounded-xl border bg-card p-3">
        <h3 className="mb-2 text-sm font-semibold">{t("verifiedSellers")}</h3>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="verified" value="1" defaultChecked={verifiedOnly} className="accent-[#1a7f45]" />
          {tCat("verifiedSellersOnly")}
        </label>
      </section>

      <section className="rounded-xl border bg-card p-3">
        <h3 className="mb-2 text-sm font-semibold">{t("condition")}</h3>
        <div className="flex flex-col gap-1.5 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="condition" value="" defaultChecked={!condition} className="accent-[#1a7f45]" />
            {t("conditionAny")}
          </label>
          {BROWSE_CONDITIONS.map((c) => (
            <label key={c} className="flex items-center gap-2">
              <input type="radio" name="condition" value={c} defaultChecked={condition === c} className="accent-[#1a7f45]" />
              {t(`condition_${c}`)}
            </label>
          ))}
        </div>
      </section>

      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" className="flex-1">
          {t("applyFilters")}
        </Button>
        {filtersActive && (
          <Link href={href({ country: null, city: null, priceMin: null, priceMax: null, verified: null, condition: null, brand: null })} className="text-sm text-muted-foreground underline">
            {t("clearFilters")}
          </Link>
        )}
      </div>
    </form>
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      {breadcrumb}
      {aboveLayout}

      <div className="flex gap-6">
        <aside className="hidden w-72 shrink-0 flex-col gap-3 lg:flex">
          {tree}
          {filters}
        </aside>

        <div className="min-w-0 flex-1">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
              {countLabel(total) && <p className="text-sm text-muted-foreground">{countLabel(total)}</p>}
            </div>
            <div className="flex items-center gap-2">
              <ParamSelect
                param="sort"
                value={sort}
                defaultValue="newest"
                ariaLabel={t("sortLabel")}
                options={[
                  { value: "newest", label: t("sortNewest") },
                  { value: "price_asc", label: t("sortPriceAsc") },
                  { value: "price_desc", label: t("sortPriceDesc") },
                ]}
              />
              <ParamSelect
                param="time"
                value={time}
                defaultValue="any"
                ariaLabel={t("timeLabel")}
                options={[
                  { value: "any", label: t("timeAny") },
                  { value: "24h", label: t("time24h") },
                  { value: "7d", label: t("time7d") },
                  { value: "30d", label: t("time30d") },
                ]}
              />
              <div className="flex overflow-hidden rounded-lg border bg-card">
                <Link href={href({ view: null })} aria-label={t("viewGrid")} aria-current={view === "grid"} className={`p-1.5 ${view === "grid" ? "bg-brand-green/15 text-[#046637]" : "text-muted-foreground hover:text-foreground"}`}>
                  <LayoutGrid className="size-4" />
                </Link>
                <Link href={href({ view: "list" })} aria-label={t("viewList")} aria-current={view === "list"} className={`p-1.5 ${view === "list" ? "bg-brand-green/15 text-[#046637]" : "text-muted-foreground hover:text-foreground"}`}>
                  <List className="size-4" />
                </Link>
              </div>
            </div>
          </div>

          {types && types.length > 0 && (
            <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="list" aria-label={t("type")}>
              <Link
                href={href({ type: null })}
                role="listitem"
                className={`shrink-0 rounded-xl border px-3 py-2 text-sm font-medium ${!selectedType ? "border-[#1a7f45] bg-brand-green/10 text-[#046637]" : "bg-card hover:bg-brand-green/10"}`}
              >
                {t("typeAll")}
              </Link>
              {types.map((ty) => (
                <Link
                  key={ty.id}
                  href={href({ type: selectedType?.id === ty.id ? null : ty.id })}
                  role="listitem"
                  className={`shrink-0 rounded-xl border px-3 py-2 text-sm font-medium ${selectedType?.id === ty.id ? "border-[#1a7f45] bg-brand-green/10 text-[#046637]" : "bg-card hover:bg-brand-green/10"}`}
                >
                  {ty.name}
                </Link>
              ))}
            </div>
          )}

          {/* Phones and tablets: the category tree and filters fold away above the results. */}
          <details className="mb-4 rounded-xl border bg-card lg:hidden">
            <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-semibold">
              <SlidersHorizontal className="size-4" />
              {t("categoriesAndFilters")}
            </summary>
            <div className="flex flex-col gap-3 p-3 pt-0">
              {tree}
              {filters}
            </div>
          </details>

          {listings.length > 0 ? (
            view === "list" ? (
              <ListingList listings={listings} favoritedIds={favoritedIds} signedIn={!!profile} />
            ) : (
              <ListingGrid layout="roomy" listings={listings} favoritedIds={favoritedIds} signedIn={!!profile} />
            )
          ) : (
            <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
              <p>{filtersActive || time !== "any" ? t("noResultsFiltered") : t("noAdsYet")}</p>
              <Link href="/listings/new" className={buttonVariants({ className: "mt-4" })}>
                {t("tilePost")}
              </Link>
            </div>
          )}

          {pages > 1 && (
            <nav aria-label={t("pagination")} className="mt-6 flex items-center justify-center gap-2 text-sm">
              {page > 1 && (
                <Link href={href({ page: String(page - 1) })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {t("previous")}
                </Link>
              )}
              <span className="text-muted-foreground">{t("pageOf", { page, pages })}</span>
              {page < pages && (
                <Link href={href({ page: String(page + 1) })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {t("next")}
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
