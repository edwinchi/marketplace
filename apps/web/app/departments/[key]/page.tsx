import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronDown, ChevronRight, Home } from "lucide-react";
import { getDepartments, isDepartmentKey, departmentCountLabel, iconSrc, type DepartmentLink, type CategoryLink } from "@/lib/departments";
import { getCategoryDescendantIds, getCategoryDirectory } from "@/lib/categories";
import { browseHref, singleParams, type BrowseParams } from "@/lib/browse";
import { DepartmentQuickNav } from "@/components/departments/department-quicknav";
import { BrowseView } from "@/components/search/browse-view";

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
// the left above the filters, the matching ads on the right (components/search/browse-view.tsx).
export default async function DepartmentPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { key } = await params;
  if (!isDepartmentKey(key)) notFound();
  const sp = singleParams<BrowseParams>(await searchParams);

  const [departments, t, tCat] = await Promise.all([getDepartments(), getTranslations("Departments"), getTranslations("Categories")]);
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
  const heading = selectedType?.name ?? selectedChild?.name ?? selected?.name ?? name;

  const base = `/departments/${key}`;
  const href = (changes: Parameters<typeof browseHref>[2]) => browseHref(base, sp, changes);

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
                href={open && !selectedChild ? href({ sub: null, sub2: null, type: null }) : href({ sub: link.id, sub2: null, type: null })}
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
                        href={href({ sub: link.id, sub2: selectedChild?.id === child.id ? null : child.id, type: null })}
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

  const breadcrumb = (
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
          <Link href={href({ sub2: null, type: null })} className={selectedChild || selectedType ? "hover:text-foreground" : "text-foreground"}>
            {selected.name}
          </Link>
        </>
      )}
      {selectedChild && (
        <>
          <ChevronRight className="size-3.5" />
          <Link href={href({ type: null })} className={selectedType ? "hover:text-foreground" : "text-foreground"}>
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
  );

  const hiddenFields: Record<string, string> = {};
  if (selected) hiddenFields.sub = selected.id;
  if (selectedChild) hiddenFields.sub2 = selectedChild.id;
  if (selectedType) hiddenFields.type = selectedType.id;

  return (
    <BrowseView
      basePath={base}
      sp={sp}
      heading={heading}
      breadcrumb={breadcrumb}
      tree={tree}
      scopeIds={scopeIds}
      countryScopeIds={department.activeCategoryIds}
      hiddenFields={hiddenFields}
      types={types.map((ty) => ({ id: ty.id, name: ty.name }))}
      selectedTypeId={selectedType?.id}
      aboveLayout={
        <DepartmentQuickNav
          className="mb-4 md:hidden"
          departments={departments.map((d) => ({ key: d.key, name: t(d.key), href: d.href, icon: iconSrc(d.icon) }))}
          activeKey={key}
        />
      }
    />
  );
}
