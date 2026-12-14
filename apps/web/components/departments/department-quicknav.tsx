import Link from "next/link";
import { cn } from "@/lib/utils";
import { DepartmentIcon } from "@/components/departments/department-icon";
import type { DepartmentKey } from "@/lib/departments";

// The hero's shortcut row: 16 departments instead of 36 categories, same look as CategoryQuickNav.
export function DepartmentQuickNav({ departments, activeKey, className }: { departments: { key: DepartmentKey; name: string; href: string }[]; activeKey?: string; className?: string }) {
  return (
    <div
      className={cn(
        "relative -mx-4 flex gap-5 overflow-x-auto bg-background/75 px-4 py-3 shadow-[0_6px_16px_-8px_rgba(0,0,0,0.18)] backdrop-blur-md sm:mx-0 sm:flex-wrap sm:rounded-xl sm:border sm:px-5 sm:py-4 sm:shadow-sm",
        className,
      )}
    >
      {departments.map((d) => (
        <Link
          key={d.key}
          href={d.href}
          aria-current={d.key === activeKey ? "page" : undefined}
          className={cn(
            "flex w-20 shrink-0 flex-col items-center gap-1.5 text-center text-xs font-medium transition-transform duration-150 hover:-translate-y-0.5",
            d.key === activeKey ? "text-[#046637]" : "text-foreground/80",
          )}
        >
          <span className={cn("flex size-11 items-center justify-center rounded-full", d.key === activeKey ? "bg-brand-green/20" : "bg-[#082040]/6")}>
            <DepartmentIcon department={d.key} className="size-5" />
          </span>
          <span className="line-clamp-2 leading-tight">{d.name}</span>
        </Link>
      ))}
    </div>
  );
}
