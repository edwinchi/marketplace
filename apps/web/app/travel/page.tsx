import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Bus } from "lucide-react";
import { getTravelAgencies } from "@/lib/travel-agencies";
import { allCities } from "@/lib/travel";
import { TravelBrowser } from "@/components/travel/travel-browser";

// Bus trips (owner, 2026-12-20): book a seat or send a parcel with Cameroon's intercity bus
// companies. The request goes to the company on WhatsApp (lib/travel.ts); MarketitNow handles no
// seats, prices or payment.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Travel");
  return { title: t("metaTitle"), description: t("metaDescription"), alternates: { canonical: "/travel" } };
}

// Fresh company list on every visit: the admin can hide a company at any time.
export const dynamic = "force-dynamic";

export default async function TravelPage() {
  const [t, locale, agencies] = await Promise.all([getTranslations("Travel"), getLocale(), getTravelAgencies()]);
  // Phone numbers stay on the server: the browser gets names, cities and language only.
  const publicAgencies = agencies.map(({ id, name, cities, language }) => ({ id, name, cities, language }));
  const keys = ["from", "to", "anyCity", "serves", "bookSeat", "sendParcel", "none", "bookingTitle", "parcelTitle", "date", "passengers", "time", "timePlaceholder", "name", "phone", "service", "vip", "classic", "item", "itemPlaceholder", "submit", "readyTitle", "readyText", "openWhatsApp", "edit", "err_from", "err_to", "err_date", "err_passengers", "err_name", "err_phone", "err_service", "err_item", "err_rate", "err_agency"] as const;
  const labels = Object.fromEntries(keys.map((k) => [k, t.raw(k) as string]));

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10" data-testid="travel-page">
      <div className="mb-6 flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#008200]/10 text-[#008200]">
          <Bus className="size-6" aria-hidden />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("title")}</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">{t("subtitle")}</p>
        </div>
      </div>

      <ol className="mb-6 hidden gap-2 text-sm sm:grid sm:grid-cols-3">
        {[t("how1"), t("how2"), t("how3")].map((step, i) => (
          <li key={step} className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2.5">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#008200] text-xs font-bold text-white">{i + 1}</span>
            {step}
          </li>
        ))}
      </ol>

      <TravelBrowser agencies={publicAgencies} cities={allCities(agencies, locale)} labels={labels} countLabel={t("companies", { count: agencies.length })} />

      <p className="mt-8 rounded-lg border border-dashed p-4 text-xs text-muted-foreground">{t("disclaimer")}</p>
    </div>
  );
}
