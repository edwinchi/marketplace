import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { ChevronRight, Home } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getDepartments, isDepartmentKey, sortDepartments, departmentCountLabel } from "@/lib/departments";
import { DepartmentQuickNav } from "@/components/departments/department-quicknav";
import { DepartmentIcon } from "@/components/departments/department-icon";
import { ListingGrid } from "@/components/listing-grid";

const LISTING_SELECT =
  "id, title, description, price_minor, currency_code, price_type, is_reserved, published_at, boost_rank, locations(city), profiles_public!listings_seller_id_fkey(account_type, email_verified), listing_media(storage_key, sort_order)";

// Leaves shown under each group before "more"; the group page lists them all.
const LEAVES_SHOWN = 6;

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

// One department: its categories and groups (most ads first), then its newest ads.
export default async function DepartmentPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!isDepartmentKey(key)) notFound();

  const [all, t, tCat, requestHeaders, { profile }] = await Promise.all([
    getDepartments(),
    getTranslations("Departments"),
    getTranslations("Categories"),
    headers(),
    getCurrentUserAndProfileForRender(),
  ]);
  const departments = sortDepartments(all, requestHeaders.get("x-vercel-ip-country"));
  const department = departments.find((d) => d.key === key)!;
  const name = t(key);
  const countLabel = (n: number) => departmentCountLabel(n, (c) => t("adsCount", { count: c }));

  const supabase = await createClient();
  const [{ data: listings }, { data: favorites }] = await Promise.all([
    department.activeCategoryIds.length
      ? supabase
          .from("listings")
          .select(LISTING_SELECT)
          .eq("status", "active")
          .in("category_id", department.activeCategoryIds)
          .order("boost_rank", { ascending: false })
          .order("published_at", { ascending: false })
          .limit(24)
      : Promise.resolve({ data: [] }),
    profile ? supabase.from("favorites").select("listing_id").eq("profile_id", profile.id) : Promise.resolve({ data: [] as { listing_id: string }[] }),
  ]);
  const favoritedIds = new Set((favorites ?? []).map((f) => f.listing_id));

  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 pt-5 pb-10 sm:px-6 lg:px-8">
      <nav aria-label={tCat("breadcrumb")} className="mb-4 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
        <Link href="/" className="flex items-center gap-1 hover:text-foreground">
          <Home className="size-3.5" />
          {tCat("home")}
        </Link>
        <ChevronRight className="size-3.5" />
        <span className="text-foreground">{name}</span>
      </nav>

      <h1 className="mb-4 flex items-center gap-3 text-2xl font-extrabold tracking-tight">
        <span className="flex size-11 items-center justify-center rounded-xl bg-[#082040]/6 text-[#082040]">
          <DepartmentIcon department={key} className="size-6" />
        </span>
        {name}
      </h1>

      <DepartmentQuickNav departments={departments.map((d) => ({ key: d.key, name: t(d.key), href: d.href }))} activeKey={key} className="mb-8" />

      <div className="flex flex-col gap-8">
        {department.roots.map((root) => (
          <section key={root.id}>
            {department.roots.length > 1 && (
              <h2 className="mb-3 flex items-baseline gap-2 text-lg font-bold">
                <Link href={root.href} className="hover:underline">
                  {root.name}
                </Link>
                {countLabel(root.count) && <span className="text-sm font-normal text-muted-foreground">{countLabel(root.count)}</span>}
              </h2>
            )}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {root.groups.map((group) => (
                <div key={group.id} className="rounded-xl border bg-card p-3">
                  <Link href={group.href} className="flex items-baseline justify-between gap-2 font-semibold hover:underline">
                    <span>{group.name}</span>
                    {countLabel(group.count) && <span className="shrink-0 text-xs font-normal text-muted-foreground">{countLabel(group.count)}</span>}
                  </Link>
                  {group.leaves.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {group.leaves.slice(0, LEAVES_SHOWN).map((leaf) => (
                        <Link key={leaf.id} href={leaf.href} className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground/80 hover:bg-brand-green/15 hover:text-foreground">
                          {leaf.name}
                        </Link>
                      ))}
                      {group.leaves.length > LEAVES_SHOWN && (
                        <Link href={group.href} className="rounded-full px-2.5 py-1 text-xs font-medium text-primary-ink hover:underline">
                          {t("moreCount", { count: group.leaves.length - LEAVES_SHOWN })}
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <h2 className="mt-10 mb-4 border-b pb-3 text-lg font-bold">{t("newestIn", { name })}</h2>
      <ListingGrid listings={listings ?? []} favoritedIds={favoritedIds} signedIn={!!profile} />
      {!listings?.length && <p className="py-8 text-center text-muted-foreground">{t("noAdsYet")}</p>}
    </div>
  );
}
