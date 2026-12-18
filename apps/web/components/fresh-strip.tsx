import Link from "next/link";
import Image from "next/image";
import { ImageOff } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getDisplayCurrency } from "@/lib/display-currency";
import { getExchangeRates } from "@/lib/exchange-rates";
import { ListingPrice } from "@/components/listing-price";
import { resolveMediaUrl } from "@/lib/media";
import { slugPath } from "@/lib/slug";

type FreshListing = {
  id: string;
  title: string;
  price_minor: number | null;
  currency_code: string;
  price_type?: string | null;
  listing_media?: { storage_key: string; sort_order: number }[] | null;
};

// Phones only: a row of the newest ads right under the search box, so a first-time visitor sees
// real things for sale on the first screen instead of only a headline and a form.
export async function FreshStrip({ listings }: { listings: FreshListing[] }) {
  if (listings.length === 0) return null;
  const [t, displayCurrency] = await Promise.all([getTranslations("Home"), getDisplayCurrency()]);
  const rates = displayCurrency ? await getExchangeRates() : null;
  return (
    <section aria-labelledby="fresh-title" data-testid="fresh-strip" className="md:hidden">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 id="fresh-title" className="text-sm font-bold">{t("freshTitle")}</h2>
        <a href="#recent" className="text-xs font-medium text-brand-green">{t("freshSeeAll")}</a>
      </div>
      <ul className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {listings.map((l) => {
          const media = [...(l.listing_media ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0];
          return (
            <li key={l.id} className="w-32 shrink-0 snap-start">
              <Link href={`/listings/${slugPath(l.title, l.id)}`} className="block overflow-hidden rounded-lg border bg-card">
                <div className="relative flex aspect-square items-center justify-center bg-muted text-muted-foreground">
                  {media ? (
                    <Image src={resolveMediaUrl(media.storage_key, process.env.NEXT_PUBLIC_SUPABASE_URL!)} alt={l.title} fill sizes="128px" className="object-cover" />
                  ) : (
                    <ImageOff className="size-5" />
                  )}
                </div>
                <div className="p-1.5">
                  <p className="text-sm font-extrabold">
                    <ListingPrice priceType={l.price_type} minorUnits={l.price_minor} currency={l.currency_code} displayCurrency={displayCurrency} rates={rates?.rates ?? null} />
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{l.title}</p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
