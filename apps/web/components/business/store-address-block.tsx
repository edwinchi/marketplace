import { getLocale, getTranslations } from "next-intl/server";
import { ChevronRight, Clock, MapPin, Store } from "lucide-react";
import { isOpenNow, safeMapsUrl, summarizeHours, type BusinessStore } from "@/lib/business-stores";
import { resolveMediaUrl } from "@/lib/media";

const PHOTOS_SHOWN = 3;

// "Store address" on a business seller's ad: shop photos, address, directions, open now /
// closed with the opening hours, and a map link, for each of the seller's stores.
export async function StoreAddressBlock({ stores, now }: { stores: BusinessStore[]; now: Date }) {
  if (!stores.length) return null;
  const [t, locale] = await Promise.all([getTranslations("Listing"), getLocale()]);
  return (
    <section className="border-t pt-4">
      <h2 className="mb-3 flex items-center gap-1.5 text-base font-semibold">
        <Store className="size-4" />
        {t("storeAddress")}
      </h2>
      <div className="flex flex-col divide-y">
        {stores.map((store) => {
          const hours = summarizeHours(store.opening_hours, locale);
          const open = isOpenNow(store.opening_hours, store.timezone, now);
          const place = [store.region, store.city].filter(Boolean).join(" • ");
          const mapQuery = [store.address, store.city, store.region].filter(Boolean).join(", ");
          const extra = store.photo_keys.length - PHOTOS_SHOWN;
          return (
            <div key={store.id} className="flex flex-col gap-1.5 py-3 text-sm first:pt-0">
              {store.photo_keys.length > 0 && (
                <div className="mb-1 flex gap-2">
                  {store.photo_keys.slice(0, PHOTOS_SHOWN).map((key, i) => (
                    <a key={key} href={resolveMediaUrl(key, process.env.NEXT_PUBLIC_SUPABASE_URL!)} target="_blank" rel="noopener noreferrer" className="relative block">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={resolveMediaUrl(key, process.env.NEXT_PUBLIC_SUPABASE_URL!)} alt="" loading="lazy" className="h-20 w-24 rounded-lg object-cover" />
                      {i === PHOTOS_SHOWN - 1 && extra > 0 && (
                        <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/55 text-sm font-bold text-white">+{extra}</span>
                      )}
                    </a>
                  ))}
                </div>
              )}
              {store.name && <p className="text-base font-semibold">{store.name}</p>}
              {place && (
                <p className="flex items-center gap-1.5 font-medium">
                  <MapPin className="size-4 shrink-0" />
                  {place}
                </p>
              )}
              <p className="font-medium">{store.address}</p>
              {store.directions && <p className="text-muted-foreground">{store.directions}</p>}
              {hours && (
                <p className="flex items-center gap-1.5">
                  <Clock className={`size-4 shrink-0 ${open ? "text-[#1a7f45]" : "text-muted-foreground"}`} />
                  <span className={open ? "font-medium text-[#1a7f45]" : "font-medium text-muted-foreground"}>{open ? t("openNow") : t("closedNow")}</span>
                  <span className="text-muted-foreground">· {hours}</span>
                </p>
              )}
              <a
                href={safeMapsUrl(store.maps_url) ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-fit items-center gap-1 font-medium text-[#008200] hover:underline"
              >
                {t("viewOnMap")}
                <ChevronRight className="size-3.5" />
              </a>
            </div>
          );
        })}
      </div>
    </section>
  );
}
