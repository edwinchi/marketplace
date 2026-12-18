import Link from "next/link";
import { cn } from "@/lib/utils";
import { AutoScrollRow } from "@/components/departments/auto-scroll-row";

// Swipeable row of departments. The homepage shows it on phones only (the sidebar does the job on
// larger screens); department pages show it everywhere, as there is no sidebar there.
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
  autoScroll?: boolean;
}) {
  const rowClass = cn(
    "relative -mx-4 flex gap-4 overflow-x-auto bg-background/75 px-4 py-3 shadow-[0_6px_16px_-8px_rgba(0,0,0,0.18)] backdrop-blur-md sm:mx-0 sm:rounded-xl sm:border sm:px-5 sm:shadow-sm",
    autoScroll && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    className,
  );
  const items = departments.map((d) => (
        <Link
          key={d.key}
          href={d.href}
          aria-current={d.key === activeKey ? "page" : undefined}
          className={cn(
            "flex w-20 shrink-0 flex-col items-center gap-1.5 text-center text-xs font-medium transition-transform duration-150 hover:-translate-y-0.5",
            d.key === activeKey ? "text-[#046637]" : "text-foreground/80",
          )}
        >
          <span className={cn("flex size-12 items-center justify-center rounded-2xl", d.key === activeKey ? "bg-brand-green/20" : "bg-[#082040]/5")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={d.icon} alt="" width={34} height={34} loading="lazy" className="size-[34px] object-contain" />
          </span>
          <span className="line-clamp-2 leading-tight">{d.name}</span>
        </Link>
      ));
  return autoScroll ? <AutoScrollRow className={rowClass}>{items}</AutoScrollRow> : <div className={rowClass}>{items}</div>;
}
