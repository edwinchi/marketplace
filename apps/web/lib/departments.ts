import { unstable_cache } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { getAllCategoryNodes } from "@/lib/categories";
import { breadcrumbSlugPath, slugPath } from "@/lib/slug";

// 16 broad departments on top of the 36 top-level categories, so buyers start from a short list
// ordered by what people trade most, then go one level down. A display layer only: categories,
// their ids and every /categories URL stay exactly as they are. Names live in messages
// (Departments.<key>).
export const DEPARTMENTS = [
  { key: "vehicles", roots: ["cars", "motorcycles", "bikes-mopeds", "car-parts", "car-misc", "caravans-camping", "watersports-boats"] },
  { key: "property", roots: ["houses-rooms", "holidays"] },
  { key: "phones", roots: ["telecom"] },
  { key: "electronics", roots: ["audio-tv-photo", "computers-software", "consoles-games"] },
  { key: "home", roots: ["home-interior", "whitegoods-appliances", "garden-patio"] },
  { key: "fashion", roots: ["womens-clothing", "mens-clothing", "jewelry-bags-beauty"] },
  { key: "kids", roots: ["children-babies"] },
  { key: "services", roots: ["services-trades"] },
  { key: "repair", roots: ["diy-renovation"] },
  { key: "business", roots: ["business-goods"] },
  { key: "leisure", roots: ["sports-fitness", "hobbies-leisure", "music-instruments", "books", "cd-dvd"] },
  { key: "tickets", roots: ["tickets"] },
  { key: "animals", roots: ["animals-supplies"] },
  { key: "jobs", roots: ["jobs"] },
  { key: "collectibles", roots: ["antiques-art", "collectibles", "stamps-coins"] },
  { key: "other", roots: ["miscellaneous", "contacts-messages"] },
] as const;

export type DepartmentKey = (typeof DEPARTMENTS)[number]["key"];

export function isDepartmentKey(key: string): key is DepartmentKey {
  return DEPARTMENTS.some((d) => d.key === key);
}

// Visitors in Africa see phones and property higher (what moves most there); everyone else gets the
// default order. Once there is real volume, ad counts take over (sortDepartments).
const AFRICA_FIRST: DepartmentKey[] = ["vehicles", "phones", "property", "electronics", "fashion", "home"];
const AFRICAN_COUNTRIES = new Set(
  ("DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ " +
    "NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW").split(" "),
);

// Ads only reorder the list once a department has this many; below it, counts are noise.
const COUNT_ORDER_THRESHOLD = 50;

export function sortDepartments<T extends { key: DepartmentKey; count: number }>(departments: T[], countryCode: string | null): T[] {
  const base = DEPARTMENTS.map((d) => d.key as DepartmentKey);
  const order = countryCode && AFRICAN_COUNTRIES.has(countryCode.toUpperCase()) ? [...AFRICA_FIRST, ...base.filter((k) => !AFRICA_FIRST.includes(k))] : base;
  const rank = (d: T) => order.indexOf(d.key);
  return [...departments].sort((a, b) => {
    const big = (d: T) => d.count >= COUNT_ORDER_THRESHOLD;
    if (big(a) && big(b)) return b.count - a.count;
    if (big(a) !== big(b)) return big(a) ? -1 : 1;
    return rank(a) - rank(b);
  });
}

// Active ads per category id (the category the ad was posted in). Cached for 5 minutes; the whole
// site has few enough active ads that one column of ids is cheap. Swap for a grouped database view
// once there are tens of thousands.
const activeCountsByCategory = unstable_cache(
  async (): Promise<Record<string, number>> => {
    const supabase = createServiceClient();
    const counts: Record<string, number> = {};
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("listings").select("category_id").eq("status", "active").range(from, from + 999);
      if (error || !data) break;
      for (const row of data) counts[row.category_id] = (counts[row.category_id] ?? 0) + 1;
      if (data.length < 1000) break;
    }
    return counts;
  },
  ["active-counts-by-category"],
  { revalidate: 300 },
);

export type DepartmentLink = { id: string; name: string; href: string; count: number };
export type DepartmentRoot = DepartmentLink & { groups: (DepartmentLink & { leaves: DepartmentLink[] })[] };
export type Department = { key: DepartmentKey; href: string; count: number; roots: DepartmentRoot[]; activeCategoryIds: string[] };

// The 16 departments with their categories, groups and leaves, each with its own ad count
// (including everything below it). activeCategoryIds lists only the categories that currently
// hold ads, which keeps "newest ads in this department" queries short.
export async function getDepartments(language?: string): Promise<Department[]> {
  const [nodes, counts] = await Promise.all([getAllCategoryNodes(language), activeCountsByCategory()]);
  const children = new Map<string, typeof nodes>();
  for (const n of nodes) {
    if (!n.parentId) continue;
    const list = children.get(n.parentId) ?? [];
    list.push(n);
    children.set(n.parentId, list);
  }
  const total = (id: string): number => (counts[id] ?? 0) + (children.get(id) ?? []).reduce((sum, c) => sum + total(c.id), 0);
  // Most ads first, then A-Z, with the catch-all "Other" entries always last.
  const catchAll = new Set(nodes.filter((n) => /(^|-)(overig|overige|other|others)(-|$)/.test(n.stableKey)).map((n) => n.id));
  const byCountThenName = <T extends { id: string; count: number; name: string }>(a: T, b: T) =>
    Number(catchAll.has(a.id)) - Number(catchAll.has(b.id)) || b.count - a.count || a.name.localeCompare(b.name);

  return DEPARTMENTS.map((dept) => {
    const roots: DepartmentRoot[] = dept.roots
      .map((key) => nodes.find((n) => !n.parentId && n.stableKey === key))
      .filter((n): n is (typeof nodes)[number] => !!n)
      .map((root) => ({
        id: root.id,
        name: root.name,
        href: `/categories/${slugPath(root.name, root.id)}`,
        count: total(root.id),
        groups: (children.get(root.id) ?? [])
          .map((group) => ({
            id: group.id,
            name: group.name,
            href: `/categories/${breadcrumbSlugPath([{ name: root.name }], group.name, group.id)}`,
            count: total(group.id),
            leaves: (children.get(group.id) ?? [])
              .map((leaf) => ({
                id: leaf.id,
                name: leaf.name,
                href: `/categories/${breadcrumbSlugPath([{ name: root.name }, { name: group.name }], leaf.name, leaf.id)}`,
                count: total(leaf.id),
              }))
              .sort(byCountThenName),
          }))
          .sort(byCountThenName),
      }));
    const ids = new Set<string>();
    const collect = (id: string) => {
      if (counts[id]) ids.add(id);
      for (const c of children.get(id) ?? []) collect(c.id);
    };
    roots.forEach((r) => collect(r.id));
    return {
      key: dept.key,
      href: `/departments/${dept.key}`,
      count: roots.reduce((sum, r) => sum + r.count, 0),
      roots,
      activeCategoryIds: [...ids],
    };
  });
}

// Counts stay hidden until a category has a meaningful number of ads: "1 ad" next to a big
// category makes the site look empty (the owner's standing request on the homepage). They appear
// on their own as the site grows.
export const COUNT_DISPLAY_MIN = 10;

export function departmentCountLabel(count: number, format: (n: number) => string): string | null {
  return count >= COUNT_DISPLAY_MIN ? format(count) : null;
}
