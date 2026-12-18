"use client";

import { useEffect, useRef, type ReactNode } from "react";

// A still category row that opens scrolled so the selected category (aria-current="page") sits in
// the middle. Together with the sticky selected item (department-quicknav.tsx), the visitor's
// category is visible at all times, also while they swipe through the others.
export function KeepActiveVisible({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = ref.current;
    const active = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !active) return;
    const target = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2;
    row.scrollLeft = Math.max(0, target);
  }, []);
  return (
    <div ref={ref} data-testid="category-row" className={className}>
      {children}
    </div>
  );
}
