"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { suggestPrice, type PriceSuggestion } from "@/app/listings/price-suggestion-action";
import { formatPrice } from "@/lib/money";

// The real price range of similar active ads (same category and currency), shown under the price
// field while posting. A database query, never an AI guess (app/listings/price-suggestion-action.ts).
// Shows nothing when there are too few similar ads or the seller's plan doesn't include it.
export function PriceRangeHint({ categoryId, currencyCode }: { categoryId: string; currencyCode: string }) {
  const t = useTranslations("PostAdForm");
  const locale = useLocale();
  const [range, setRange] = useState<{ key: string; value: PriceSuggestion } | null>(null);
  const key = `${categoryId}:${currencyCode}`;

  useEffect(() => {
    let live = true;
    suggestPrice(categoryId, currencyCode)
      .then((r) => {
        if (live && !("error" in r)) setRange({ key: `${categoryId}:${currencyCode}`, value: r });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [categoryId, currencyCode]);

  if (!range || range.key !== key) return null;
  const r = range.value;
  return (
    <p className="mt-2 text-xs text-muted-foreground" data-testid="price-range-hint">
      {t("similarAds", {
        min: formatPrice(r.minMinor, r.currencyCode, locale, false),
        max: formatPrice(r.maxMinor, r.currencyCode, locale, false),
        median: formatPrice(r.medianMinor, r.currencyCode, locale, false),
        count: r.count,
      })}
    </p>
  );
}
