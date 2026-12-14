"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type SidebarLink = { name: string; href: string; countLabel: string | null };
export type SidebarDepartment = {
  key: string;
  name: string;
  href: string;
  countLabel: string | null;
  icon: ReactNode;
  links: SidebarLink[];
  seeAllLabel: string;
};

// Homepage department list: icon, name, ad count, chevron. Hovering (or keyboard focus) opens a
// panel beside the list with that department's categories and their counts; clicking a row opens
// the department page, which is also what touch devices get.
export function DepartmentSidebar({ departments, heading }: { departments: SidebarDepartment[]; heading: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const active = departments.find((d) => d.key === open) ?? null;

  return (
    <nav aria-label={heading} className="relative" onMouseLeave={() => setOpen(null)}>
      <h2 className="mb-2 px-2 text-sm font-semibold">{heading}</h2>
      <ul className="overflow-hidden rounded-xl border bg-card shadow-sm">
        {departments.map((d) => (
          <li key={d.key} className="border-b last:border-b-0">
            <Link
              href={d.href}
              onMouseEnter={() => setOpen(d.key)}
              onFocus={() => setOpen(d.key)}
              aria-expanded={open === d.key}
              className={`flex items-center gap-3 px-3 py-2.5 transition-colors ${open === d.key ? "bg-brand-green/10" : "hover:bg-brand-green/10"}`}
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#082040]/6 text-[#082040]">{d.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{d.name}</span>
                {d.countLabel && <span className="block text-xs text-muted-foreground">{d.countLabel}</span>}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>

      {active && active.links.length > 0 && (
        <div className="absolute top-8 left-full z-30 ml-2 hidden max-h-[80vh] w-[min(36rem,60vw)] overflow-y-auto rounded-xl border bg-card p-4 shadow-xl lg:block">
          <p className="mb-3 flex items-center gap-2 font-semibold">
            {active.icon}
            {active.name}
          </p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1">
            {active.links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="flex items-baseline justify-between gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-brand-green/10">
                  <span className="truncate">{l.name}</span>
                  {l.countLabel && <span className="shrink-0 text-xs text-muted-foreground">{l.countLabel}</span>}
                </Link>
              </li>
            ))}
          </ul>
          <Link href={active.href} className="mt-3 inline-block text-sm font-medium text-primary-ink underline-offset-2 hover:underline">
            {active.seeAllLabel}
          </Link>
        </div>
      )}
    </nav>
  );
}
