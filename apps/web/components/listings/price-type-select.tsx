"use client";

import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PRICE_TYPES, parsePriceType, type PriceType } from "@/lib/price-types";

// Shared by the posting wizard and the edit form. Controlled, so the caller can hide the price
// input for types without an amount (free, swap, see description, price on request).
export function PriceTypeSelect({ value, onChange }: { value: PriceType; onChange: (value: PriceType) => void }) {
  const t = useTranslations("PostAdForm");
  const label = (type: PriceType) => t(`pt_${type}`);
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="price_type">{t("priceType")}</Label>
      <Select name="price_type" value={value} onValueChange={(v) => v && onChange(parsePriceType(v))}>
        <SelectTrigger id="price_type" className="w-full sm:w-56">
          <SelectValue>{(v: string | null) => label(parsePriceType(v))}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {PRICE_TYPES.map((type) => (
            <SelectItem key={type} value={type}>
              {label(type)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
