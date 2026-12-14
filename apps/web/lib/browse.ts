// Shared by the department and category search pages (components/search/browse-view.tsx).

export type BrowseParams = {
  sub?: string;
  sub2?: string;
  type?: string;
  country?: string;
  city?: string;
  priceMin?: string;
  priceMax?: string;
  verified?: string;
  condition?: string;
  brand?: string;
  sort?: string;
  time?: string;
  view?: string;
  page?: string;
};

export const BROWSE_CONDITIONS = ["new", "as_new", "good", "fair", "for_parts"] as const;

// A link on `basePath` that keeps the current filters and changes the given ones (null removes).
// Any change other than the page itself goes back to page 1.
export function browseHref(basePath: string, sp: BrowseParams, changes: Partial<Record<keyof BrowseParams, string | null>>): string {
  const next = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v) next.set(k, v);
  for (const [k, v] of Object.entries(changes)) {
    if (v) next.set(k, v);
    else next.delete(k);
  }
  if (!("page" in changes)) next.delete("page");
  const qs = next.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}
