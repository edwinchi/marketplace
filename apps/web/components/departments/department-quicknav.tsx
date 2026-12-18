import Link from "next/link";
import { cn } from "@/lib/utils";
import { AutoScrollRow } from "@/components/departments/auto-scroll-row";
import { KeepActiveVisible } from "@/components/departments/keep-active-visible";

// Swipeable row of departments. The homepage shows it on phones only (the sidebar does the job on
// larger screens); department pages show it everywhere, as there is no sidebar there.
// The selected department is always visible and clearly highlighted: the row opens scrolled to it,
// and it is sticky on both edges, so swiping through the others never moves it out of sight.
export function DepartmentQuickNav({
  departments,
  activeKey,
  className,
  autoScroll = false,
}: {
  departments: { key: string; name: string; href: string; icon: string }[];
  activeKey?: string;
  className?: string;
  // Homepage on phones: the row glides on its own (components/departments/auto-scroll-row.tsx).
  // Never when a department is selected, so it can't move away from it.
  autoScroll?: boolean;
}) {
  const glide = autoScroll && !activeKey;
  const rowClass = cn(
    "relative -mx-4 flex gap-4 overflow-x-auto bg-background/75 px-4 py-3 shadow-[0_6px_16px_-8px_rgba(0,0,0,0.18)] backdrop-blur-md sm:mx-0 sm:rounded-xl sm:border sm:px-5 sm:shadow-sm",
    glide && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    className,
  );
  const items = departments.map((d) => {
    const active = d.key === activeKey;
    return (
      <Link
        key={d.key}
        href={d.href}
        aria-current={active ? "page" : undefined}
        data-active={active || undefined}
        className={cn(
          "flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-2xl text-center text-xs transition-transform duration-150 hover:-translate-y-0.5",
          active
            ? "sticky right-1 left-1 z-10 bg-background px-1 py-1 font-bold text-[#046637] shadow-[0_2px_10px_rgba(0,0,0,0.12)] ring-2 ring-brand-green"
            : "font-medium text-foreground/80",
        )}
      >
        <span className={cn("flex size-12 items-center justify-center rounded-2xl", active ? "bg-brand-green/20" : "bg-[#082040]/5")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={d.icon} alt="" width={34} height={34} loading="lazy" className="size-[34px] object-contain" />
        </span>
        <span className="line-clamp-2 leading-tight">{d.name}</span>
      </Link>
    );
  });
  if (glide) return <AutoScrollRow className={rowClass}>{items}</AutoScrollRow>;
  return activeKey ? <KeepActiveVisible className={rowClass}>{items}</KeepActiveVisible> : <div className={rowClass}>{items}</div>;
}
