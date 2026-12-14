"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// A dropdown that sets one URL parameter on the current page and keeps every other one (filters,
// view), going back to page 1 because a new sort or filter makes the old page number meaningless.
// The default value is left out of the URL.
export function ParamSelect({
  param,
  value,
  defaultValue,
  options,
  ariaLabel,
}: {
  param: string;
  value: string;
  defaultValue: string;
  options: { value: string; label: string }[];
  ariaLabel: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const label = (v: string | null) => options.find((o) => o.value === v)?.label ?? options[0]?.label;

  function onChange(next: string | null) {
    if (!next) return;
    const params = new URLSearchParams(searchParams.toString());
    if (next === defaultValue) params.delete(param);
    else params.set(param, next);
    params.delete("page");
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" aria-label={ariaLabel} className="w-auto bg-card">
        <SelectValue>{label}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
