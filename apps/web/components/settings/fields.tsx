"use client";

import { useState, type ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

// Small client wrappers so server-rendered settings forms can use the Base UI controls.

export function SelectField({
  id,
  name,
  defaultValue,
  placeholder,
  options,
  onValueChange,
}: {
  id: string;
  name: string;
  defaultValue?: string;
  placeholder: string;
  options: { value: string; label: string }[];
  onValueChange?: (value: string) => void;
}) {
  return (
    <Select name={name} defaultValue={defaultValue || undefined} onValueChange={(v) => onValueChange?.(String(v ?? ""))}>
      <SelectTrigger id={id} className="h-11 w-full">
        <SelectValue>
          {(value: string | null) => options.find((o) => o.value === value)?.label ?? <span className="text-muted-foreground">{placeholder}</span>}
        </SelectValue>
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

export function ChoiceCards({
  name,
  defaultValue,
  options,
}: {
  name: string;
  defaultValue: string;
  options: { value: string; label: string; hint?: string; disabled?: boolean }[];
}) {
  return (
    <RadioGroup name={name} defaultValue={defaultValue} className="gap-2">
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors has-data-checked:border-[#008848] has-data-checked:bg-[#008848]/5",
            o.disabled && "cursor-not-allowed opacity-60"
          )}
        >
          <RadioGroupItem value={o.value} disabled={o.disabled} className="mt-0.5" />
          <span className="text-sm">
            <span className="font-medium">{o.label}</span>
            {o.hint && <span className="mt-0.5 block text-xs text-muted-foreground">{o.hint}</span>}
          </span>
        </label>
      ))}
    </RadioGroup>
  );
}

export function SwitchRow({ name, defaultChecked, label, hint }: { name: string; defaultChecked: boolean; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4 transition-colors hover:bg-muted/40">
      <span className="text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="mt-1 block text-xs/5 text-muted-foreground">{hint}</span>}
      </span>
      <Switch name={name} defaultChecked={defaultChecked} />
    </label>
  );
}

// Delivery fee: free / fixed amount / depends on the order, with the amount field only for "fixed".
export function FeeField({
  defaultType,
  defaultAmount,
  currency,
  labels,
}: {
  defaultType: string;
  defaultAmount: string;
  currency: string;
  labels: { fee: string; free: string; fixed: string; varies: string; amount: string };
}) {
  const [type, setType] = useState(defaultType);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">{labels.fee} *</span>
        <SelectField
          id="fee_type"
          name="fee_type"
          defaultValue={defaultType}
          placeholder={labels.fee}
          onValueChange={setType}
          options={[
            { value: "free", label: labels.free },
            { value: "fixed", label: labels.fixed },
            { value: "varies", label: labels.varies },
          ]}
        />
      </div>
      {type === "fixed" && (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {labels.amount} ({currency})
          <input
            name="fee"
            inputMode="decimal"
            required
            defaultValue={defaultAmount}
            className="h-11 rounded-lg border border-input bg-transparent px-3 text-sm font-normal outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </label>
      )}
    </div>
  );
}
