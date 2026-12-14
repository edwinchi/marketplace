import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronRight, Home } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getDepartments, isDepartmentKey, departmentCountLabel, iconSrc } from "@/lib/departments";
import { DepartmentQuickNav } from "@/components/departments/department-quicknav";
import { ListingGrid } from "@/components/listing-grid";

const LISTING_SELECT =
  "id, title, description, price_minor, currency_code, price_type, is_reserved, published_at, boost_rank, locations(city), profiles_public!listings_seller_id_fkey(account_type, email_verified), listing_media(storage_key, sort_order)";

// Subcategories shown on each card before "more" (the full third level fits); the category page lists them all.
const LEAVES_SHOWN = 24;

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

  const [departments, t, tCat, { profile }] = await Promise.all([
    getDepartments(),
    getTranslations("Departments"),
    getTranslations("Categories"),
    getCurrentUserAndProfileForRender(),
  ]);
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
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={iconSrc(department.icon)} alt="" width={34} height={34} className="size-[34px] object-contain" />
        </span>
        {name}
      </h1>

      <DepartmentQuickNav departments={departments.map((d) => ({ key: d.key, name: t(d.key), href: d.href, icon: iconSrc(d.icon) }))} activeKey={key} className="mb-8" />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {department.links.map((link) => (
          <div key={link.id} className="rounded-xl border bg-card p-3">
            <Link href={link.href} className="flex items-center gap-3 font-semibold hover:underline">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#082040]/5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={iconSrc(link.icon)} alt="" width={32} height={32} loading="lazy" className="size-8 object-contain" />
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                {link.name}
                {countLabel(link.count) && <span className="block text-xs font-normal text-muted-foreground">{countLabel(link.count)}</span>}
              </span>
            </Link>
            {link.children.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {link.children.slice(0, LEAVES_SHOWN).map((child) => (
                  <Link key={child.id} href={child.href} className="rounded-full bg-muted px-2.5 py-1 text-xs text-foreground/80 hover:bg-brand-green/15 hover:text-foreground">
                    {child.name}
                  </Link>
                ))}
                {link.children.length > LEAVES_SHOWN && (
                  <Link href={link.href} className="rounded-full px-2.5 py-1 text-xs font-medium text-primary-ink hover:underline">
                    {t("moreCount", { count: link.children.length - LEAVES_SHOWN })}
                  </Link>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <h2 className="mt-10 mb-4 border-b pb-3 text-lg font-bold">{t("newestIn", { name })}</h2>
      <ListingGrid listings={listings ?? []} favoritedIds={favoritedIds} signedIn={!!profile} />
      {!listings?.length && <p className="py-8 text-center text-muted-foreground">{t("noAdsYet")}</p>}
    </div>
  );
}
