"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";

// Plus/Premium are real now -- platform-charged (no Stripe Connect transfer, same non-transfer
// pattern as the ad-bump/Business-subscription fees), applied via a Stripe Checkout redirect after
// the listing itself is created (see createListing's tail in app/listings/actions.ts) rather than
// blocking listing creation on payment. "Shown more/most often" is a real, structural effect, not
// just copy: every buyer-facing browse/search query orders by listings.boost_rank first
// (0=free/1=plus/2=premium), then recency -- see categories/[...slug]/page.tsx, cities/[city]/
// page.tsx, lib/cars-landing.ts.
function formatCents(cents: number, locale: string) {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(cents / 100);
}

export function AdvertiseTierSelector({
  plusPriceCents,
  premiumPriceCents,
  initialTier = "free",
}: {
  plusPriceCents: number;
  premiumPriceCents: number;
  // Lets the edit form pre-select whatever tier the listing is already on (derived from
  // boost_rank), instead of every re-edit visually resetting to Free even though the seller
  // already paid for Plus/Premium.
  initialTier?: "free" | "plus" | "premium";
}) {
  const t = useTranslations("PostAdForm");
  const locale = useLocale();
  const [selected, setSelected] = useState<"free" | "plus" | "premium">(initialTier);

  const TIERS = [
    { id: "free" as const, name: t("tierFree"), priceCents: 0, blurb: t("blurbFree"), features: [t("listed4Weeks")] },
    { id: "plus" as const, name: t("tierPlus"), priceCents: plusPriceCents, blurb: t("blurbPlus"), features: [t("listed4Weeks"), t("shownMore")] },
    {
      id: "premium" as const,
      name: t("tierPremium"),
      priceCents: premiumPriceCents,
      blurb: t("blurbPremium"),
      features: [t("listed4Weeks"), t("shownMost")],
    },
  ];

  return (
    <div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {TIERS.map((tier) => (
          <label
            key={tier.id}
            className="flex cursor-pointer flex-col gap-1 rounded-lg border p-4 text-sm transition-colors has-checked:border-primary has-checked:ring-1 has-checked:ring-primary hover:border-primary/50"
          >
            <input
              type="radio"
              name="advertise_tier"
              value={tier.id}
              checked={selected === tier.id}
              onChange={() => setSelected(tier.id)}
              className="sr-only"
            />
            <span className="font-semibold">
              {tier.name} · {formatCents(tier.priceCents, locale)}
            </span>
            <span className="text-muted-foreground">{tier.blurb}</span>
            <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
              {tier.features.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </label>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between border-t pt-4">
        <span className="text-lg font-semibold">{t("total", { amount: formatCents(TIERS.find((x) => x.id === selected)?.priceCents ?? 0, locale) })}</span>
      </div>
    </div>
  );
}
