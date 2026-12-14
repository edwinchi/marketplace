import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronDown, ChevronRight, Home, LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getDepartments, isDepartmentKey, departmentCountLabel, iconSrc, type DepartmentLink, type CategoryLink } from "@/lib/departments";
import { ANCHOR_COUNTRIES, getCountryName } from "@/lib/countries";
import { getCategoryDescendantIds, getCategoryDirectory } from "@/lib/categories";
import { DepartmentQuickNav } from "@/components/departments/department-quicknav";
import { ListingGrid } from "@/components/listing-grid";
import { ListingList } from "@/components/listing-list";
import { ParamSelect } from "@/components/param-select";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";

const PAGE_SIZE = 40;
// Matches nothing: PostgREST drops an empty in() filter instead of matching no rows.
const NO_MATCH_ID = "00000000-0000-0000-0000-000000000000";
const CONDITIONS = ["new", "as_new", "good", "fair", "for_parts"] as const;
const SORTS = ["newest", "price_asc", "price_desc"] as const;
const TIMES = { any: 0, "24h": 1, "7d": 7, "30d": 30 } as const;

type Params = {
  sub?: string;
  sub2?: string;
  type?: string;
  country?: string;
  city?: string;
  priceMin?: string;
  priceMax?: string;
  verified?: string;
  condition?: string;
  sort?: string;
  time?: string;
  view?: string;
  page?: string;
};

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const { key } = await params;
  if (!isDepartmentKey(key)) return {};
  const t = await getTranslations("Departments");
  const name = t(key);
  return {
    title: t("metaTitle", { name }),
    description: t("metaDescription", { name }),
    alternates: { canonical: `/departments/${key}` },
  };
}

// A department as a search page: its subcategories (and the selected one's own subcategories) on
// the left with the filters, the matching ads on the right with sort, time and grid/list.
export default async function DepartmentPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Params> }) {
  const { key } = await params;
  if (!isDepartmentKey(key)) notFound();
  const sp = await searchParams;

  const [departments, t, tCat, { profile }] = await Promise.all([
    getDepartments(),
    getTranslations("Departments"),
    getTranslations("Categories"),
    getCurrentUserAndProfileForRender(),
  ]);
  const department = departments.find((d) => d.key === key)!;
  const name = t(key);
  const countLabel = (n: number) => departmentCountLabel(n, (c) => t("adsCount", { count: c }));

  const selected: DepartmentLink | undefined = department.links.find((l) => l.id === sp.sub);
  const selectedChild: CategoryLink | undefined = selected?.children.find((c) => c.id === sp.sub2);
  // "Type": the selected entry's own subcategories (e.g. Women's Clothing > Dresses, Tops), shown
  // as a row above the ads once there is no deeper level in the menu on the left.
  const typeParent = selectedChild ?? (selected && selected.children.length === 0 ? selected : undefined);
  const types = typeParent ? (await getCategoryDirectory(typeParent.id)).children : [];
  const selectedType = types.find((ty) => ty.id === sp.type);
  const scopeIds = selectedType
    ? await getCategoryDescendantIds(selectedType.id)
    : (selectedChild?.activeIds ?? selected?.activeIds ?? department.activeCategoryIds);
  const scopeName = selectedType?.name ?? selectedChild?.name ?? selected?.name ?? name;

  const sort = (SORTS as readonly string[]).includes(sp.sort ?? "") ? (sp.sort as (typeof SORTS)[number]) : "newest";
  const time: keyof typeof TIMES = sp.time && sp.time in TIMES ? (sp.time as keyof typeof TIMES) : "any";
  const view = sp.view === "list" ? "list" : "grid";
  const page = Math.max(1, Number(sp.page) || 1);
  const country = ANCHOR_COUNTRIES.some((c) => c.code === sp.country) ? sp.country! : "";
  const city = (sp.city ?? "").trim();
  const verifiedOnly = sp.verified === "1";
  const condition = (CONDITIONS as readonly string[]).includes(sp.condition ?? "") ? sp.condition! : "";
  const priceMin = Number(sp.priceMin);
  const priceMax = Number(sp.priceMax);

  const supabase = await createClient();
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

  const [{ data: listings, count, error }, { data: favorites }, { data: countryRows }] = await Promise.all([
    query,
    profile ? supabase.from("favorites").select("listing_id").eq("profile_id", profile.id) : Promise.resolve({ data: [] as { listing_id: string }[] }),
    // The countries this department actually has ads in, for the Location filter.
    department.activeCategoryIds.length
      ? supabase.from("listings").select("locations(country_code)").eq("status", "active").in("category_id", department.activeCategoryIds).limit(1000)
      : Promise.resolve({ data: [] as { locations: { country_code: string } | null }[] }),
  ]);
  if (error) console.error("Department listings query failed:", error);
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

  // Links that keep the current filters and change one thing.
  const base = `/departments/${key}`;
  const withParams = (changes: Partial<Record<keyof Params, string | null>>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v) next.set(k, v);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in changes)) next.delete("page");
    const qs = next.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const heading = country ? t("inCountry", { name: scopeName, country: getCountryName(country) }) : scopeName;
  const filtersActive = !!(country || city || verifiedOnly || condition || sp.priceMin || sp.priceMax);

  const filters = (
    <form method="get" action={base} className="flex flex-col gap-3">
      {selected && <input type="hidden" name="sub" value={selected.id} />}
      {selectedChild && <input type="hidden" name="sub2" value={selectedChild.id} />}
      {selectedType && <input type="hidden" name="type" value={selectedType.id} />}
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
          {CONDITIONS.map((c) => (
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
          <Link href={withParams({ country: null, city: null, priceMin: null, priceMax: null, verified: null, condition: null })} className="text-sm text-muted-foreground underline">
            {t("clearFilters")}
          </Link>
        )}
      </div>
    </form>
  );

  const tree = (
    <nav aria-label={name} className="rounded-xl border bg-card p-3 text-sm">
      <Link href={base} className={`mb-1 flex items-center gap-2 font-semibold ${!selected ? "text-[#046637]" : "hover:underline"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={iconSrc(department.icon)} alt="" width={22} height={22} className="size-[22px] object-contain" />
        {name}
      </Link>
      <ul className="flex flex-col">
        {department.links.map((link) => {
          const open = selected?.id === link.id;
          return (
            <li key={link.id}>
              <Link
                href={open && !selectedChild ? withParams({ sub: null, sub2: null, type: null }) : withParams({ sub: link.id, sub2: null, type: null })}
                className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${open ? "bg-brand-green/10 font-medium text-[#046637]" : "text-foreground/85 hover:bg-brand-green/10"}`}
              >
                <span>
                  {link.name}
                  {countLabel(link.count) && <span className="ml-1 text-xs text-muted-foreground">| {link.count}</span>}
                </span>
                {link.children.length > 0 && (open ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />)}
              </Link>
              {open && link.children.length > 0 && (
                <ul className="my-1 ml-3 flex flex-col border-l pl-2">
                  {link.children.map((child) => (
                    <li key={child.id}>
                      <Link
                        href={withParams({ sub: link.id, sub2: selectedChild?.id === child.id ? null : child.id, type: null })}
                        className={`block rounded-md px-2 py-0.5 ${selectedChild?.id === child.id ? "bg-brand-green/10 font-medium text-[#046637]" : "text-foreground/75 hover:bg-brand-green/10"}`}
                      >
                        {child.name}
                        {countLabel(child.count) && <span className="ml-1 text-xs text-muted-foreground">| {child.count}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      <nav aria-label={tCat("breadcrumb")} className="mb-3 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <Link href="/" className="flex items-center gap-1 hover:text-foreground">
          <Home className="size-3.5" />
          {tCat("home")}
        </Link>
        <ChevronRight className="size-3.5" />
        <Link href={base} className={selected ? "hover:text-foreground" : "text-foreground"}>
          {name}
        </Link>
        {selected && (
          <>
            <ChevronRight className="size-3.5" />
            <Link href={withParams({ sub2: null, type: null })} className={selectedChild || selectedType ? "hover:text-foreground" : "text-foreground"}>
              {selected.name}
            </Link>
          </>
        )}
        {selectedChild && (
          <>
            <ChevronRight className="size-3.5" />
            <Link href={withParams({ type: null })} className={selectedType ? "hover:text-foreground" : "text-foreground"}>
              {selectedChild.name}
            </Link>
          </>
        )}
        {selectedType && (
          <>
            <ChevronRight className="size-3.5" />
            <span className="text-foreground">{selectedType.name}</span>
          </>
        )}
      </nav>

      <DepartmentQuickNav
        className="mb-4 md:hidden"
        departments={departments.map((d) => ({ key: d.key, name: t(d.key), href: d.href, icon: iconSrc(d.icon) }))}
        activeKey={key}
      />

      <div className="flex gap-6">
        <aside className="hidden w-72 shrink-0 flex-col gap-3 lg:flex">
          {tree}
          {filters}
        </aside>

        <div className="min-w-0 flex-1">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">{heading}</h1>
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
                <Link href={withParams({ view: null })} aria-label={t("viewGrid")} aria-current={view === "grid"} className={`p-1.5 ${view === "grid" ? "bg-brand-green/15 text-[#046637]" : "text-muted-foreground hover:text-foreground"}`}>
                  <LayoutGrid className="size-4" />
                </Link>
                <Link href={withParams({ view: "list" })} aria-label={t("viewList")} aria-current={view === "list"} className={`p-1.5 ${view === "list" ? "bg-brand-green/15 text-[#046637]" : "text-muted-foreground hover:text-foreground"}`}>
                  <List className="size-4" />
                </Link>
              </div>
            </div>
          </div>

          {types.length > 0 && (
            <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="list" aria-label={t("type")}>
              <Link
                href={withParams({ type: null })}
                role="listitem"
                className={`shrink-0 rounded-xl border px-3 py-2 text-sm font-medium ${!selectedType ? "border-[#1a7f45] bg-brand-green/10 text-[#046637]" : "bg-card hover:bg-brand-green/10"}`}
              >
                {t("typeAll")}
              </Link>
              {types.map((ty) => (
                <Link
                  key={ty.id}
                  href={withParams({ type: selectedType?.id === ty.id ? null : ty.id })}
                  role="listitem"
                  className={`shrink-0 rounded-xl border px-3 py-2 text-sm font-medium ${selectedType?.id === ty.id ? "border-[#1a7f45] bg-brand-green/10 text-[#046637]" : "bg-card hover:bg-brand-green/10"}`}
                >
                  {ty.name}
                </Link>
              ))}
            </div>
          )}

          {/* Phones and tablets: subcategories and filters fold away above the results. */}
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

          {listings && listings.length > 0 ? (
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
                <Link href={withParams({ page: String(page - 1) })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {t("previous")}
                </Link>
              )}
              <span className="text-muted-foreground">{t("pageOf", { page, pages })}</span>
              {page < pages && (
                <Link href={withParams({ page: String(page + 1) })} className={buttonVariants({ variant: "outline", size: "sm" })}>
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
