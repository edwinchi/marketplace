"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Globe } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// "Country: Cameroon ▾" above search results (lib/search-country.ts). Choosing one reloads the
// results for that country (or all countries) and keeps the rest of the search.
export function CountrySwitcher({ current, options, label, allLabel }: { current: string | null; options: { code: string; name: string }[]; label: string; allLabel: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const items = [{ value: "all", label: allLabel }, ...options.map((o) => ({ value: o.code, label: o.name }))];
  return (
    <div className="flex items-center gap-2 text-sm" data-testid="country-switcher">
      <Globe className="size-4 text-muted-foreground" aria-hidden />
      <span className="text-muted-foreground">{label}</span>
      <Select
        value={current ?? "all"}
        items={items}
        onValueChange={(value) => {
          const next = new URLSearchParams(params.toString());
          next.set("country", String(value ?? "all"));
          next.delete("page");
          router.push(`${pathname}?${next.toString()}`);
        }}
      >
        <SelectTrigger aria-label={label} className="h-8 w-48 text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
