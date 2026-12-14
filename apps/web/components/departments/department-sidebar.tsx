"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

export type SidebarLink = { name: string; href: string; countLabel: string | null; icon: string; hasSubs?: boolean };
export type SidebarDepartment = {
  key: string;
  name: string;
  href: string;
  countLabel: string | null;
  icon: string;
  links: SidebarLink[];
  seeAllLabel: string;
};

// While a panel is open, a newly hovered row only takes over after this pause, so moving the mouse
// diagonally from a row into the panel (across other rows) doesn't switch department on the way.
const SWITCH_DELAY_MS = 180;
// Leaving the whole menu closes the panel after this grace period, so a slightly wobbly path back
// in doesn't make it flicker shut.
const CLOSE_DELAY_MS = 250;

function Icon({ src, size }: { src: string; size: number }) {
  // Plain <img>: tiny pre-sized PNGs (public/icons/cat), no optimisation round trip needed.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={size} height={size} loading="lazy" decoding="async" className="shrink-0 object-contain" style={{ width: size, height: size }} />;
}

// Homepage department list: icon, name, ad count, chevron. Hovering (or keyboard focus) slides a
// panel out right next to the list, from its top edge and as tall as the list, with that
// department's subcategories one per row. Clicking a row opens the department page, which is also
// what touch devices get.
export function DepartmentSidebar({ departments, heading }: { departments: SidebarDepartment[]; heading: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const switchTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const active = departments.find((d) => d.key === open) ?? null;

  const clear = (timer: React.RefObject<number | null>) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(
    () => () => {
      clear(switchTimer);
      clear(closeTimer);
    },
    [],
  );

  const hoverRow = (key: string) => {
    clear(closeTimer);
    clear(switchTimer);
    if (open === null) setOpen(key);
    else if (open !== key) switchTimer.current = window.setTimeout(() => setOpen(key), SWITCH_DELAY_MS);
  };
  const enterPanel = () => {
    clear(switchTimer);
    clear(closeTimer);
  };
  const leaveMenu = () => {
    clear(switchTimer);
    clear(closeTimer);
    closeTimer.current = window.setTimeout(() => setOpen(null), CLOSE_DELAY_MS);
  };

  return (
    <nav aria-label={heading} onMouseLeave={leaveMenu} onMouseEnter={() => clear(closeTimer)}>
      <h2 className="mb-2 px-2 text-sm font-semibold">{heading}</h2>
      <div className="relative">
        <ul className="overflow-hidden rounded-xl border bg-card shadow-sm">
          {departments.map((d) => (
            <li key={d.key} className="border-b last:border-b-0">
              <Link
                href={d.href}
                onMouseEnter={() => hoverRow(d.key)}
                onFocus={() => {
                  clear(switchTimer);
                  setOpen(d.key);
                }}
                aria-expanded={open === d.key}
                className={`flex items-center gap-3 px-3 py-2 transition-colors ${open === d.key ? "bg-brand-green/10" : "hover:bg-brand-green/10"}`}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#082040]/5">
                  <Icon src={d.icon} size={30} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm leading-tight font-medium">{d.name}</span>
                  {d.countLabel && <span className="block text-xs text-muted-foreground">{d.countLabel}</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>

        {active && active.links.length > 0 && (
          // Flush against the list (no gap to cross) and as tall as it, so every row has a straight
          // path sideways into it. The visible box inside is sticky: it starts at the list's top but
          // stays on screen when the page is scrolled down to the last departments, instead of
          // opening above the viewport where nobody sees it.
          <div className="absolute inset-y-0 left-full z-30 hidden w-72 lg:block" onMouseEnter={enterPanel}>
            <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-xl border bg-card shadow-xl">
              <ul>
                {active.links.map((l) => (
                  <li key={l.href} className="border-b last:border-b-0">
                    <Link href={l.href} className="flex items-center gap-2.5 px-3 py-1.5 transition-colors hover:bg-brand-green/10">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#082040]/5">
                        <Icon src={l.icon} size={26} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm leading-tight font-medium">{l.name}</span>
                        {l.countLabel && <span className="block text-xs text-muted-foreground">{l.countLabel}</span>}
                      </span>
                      {l.hasSubs && <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href={active.href} className="block px-3 py-2 text-sm font-medium text-primary-ink hover:underline">
                    {active.seeAllLabel}
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
