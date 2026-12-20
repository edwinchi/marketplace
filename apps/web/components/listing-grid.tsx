import { resolveMediaUrl } from "@/lib/media";
import { ListingCard } from "@/components/listing-card";

type Listing = {
  id: string;
  title: string;
  price_minor: number | null;
  currency_code: string;
  // Optional so a caller whose query predates these still type-checks; without them the card just
  // shows the amount and no Reserved badge.
  price_type?: string | null;
  is_reserved?: boolean | null;
  locations: { city: string | null } | { city: string | null }[] | null;
  listing_media: { storage_key: string; sort_order: number }[] | null;
  // Optional: shown on the card when the caller's query selects them (city + date line, Promoted).
  pickup_available?: boolean | null;
  delivery_available?: boolean | null;
  published_at?: string | null;
  boost_rank?: number | null;
  // Optional: a 2-line snippet and seller tags (Verified, Business) when the query selects them.
  description?: string | null;
  condition_code?: string | null;
  chips?: string[];
  profiles_public?: SellerTags | SellerTags[] | null;
};

type SellerTags = { account_type?: string | null; verified?: boolean | null };

// Sellers type their city in any case ("ZWOLLE", "zwolle"): show all-caps or all-lowercase names
// as "Zwolle", "Den Haag", "'s-Hertogenbosch"; mixed-case names are left as typed.
export function displayCity(city: string | null | undefined): string | null {
  const c = city?.trim();
  if (!c) return null;
  if (c !== c.toUpperCase() && c !== c.toLowerCase()) return c;
  return c.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

// "wide" (default): up to 7 columns on large screens. "roomy": at most 5, bigger cards (homepage).
// "tiles": the homepage's Most viewed / Featured tabs (owner, 2026-12-20) -- photo, title and price
// only, 5 columns on wide screens and always two rows: tiles past two rows are hidden (2 columns:
// 4 shown, 3: 6, 4: 8, 5: 10).
const GRID_CLASSES = {
  tiles:
    "grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 [&>*:nth-child(n+5)]:hidden sm:[&>*:nth-child(n+5)]:flex sm:[&>*:nth-child(n+7)]:hidden lg:[&>*:nth-child(n+7)]:flex lg:[&>*:nth-child(n+9)]:hidden xl:[&>*:nth-child(n+9)]:flex xl:[&>*:nth-child(n+11)]:hidden",
  wide: "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7",
  roomy: "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
} as const;

export function ListingGrid({
  listings,
  favoritedIds,
  signedIn,
  layout = "wide",
}: {
  listings: Listing[];
  favoritedIds: Set<string>;
  signedIn: boolean;
  layout?: keyof typeof GRID_CLASSES;
}) {
  return (
    <div className={GRID_CLASSES[layout]}>
      {listings.map((l) => {
        const sortedMedia = [...(l.listing_media ?? [])].sort((a, b) => a.sort_order - b.sort_order);
        const media = sortedMedia[0];
        const location = Array.isArray(l.locations) ? l.locations[0] : l.locations;
        const seller = Array.isArray(l.profiles_public) ? l.profiles_public[0] : l.profiles_public;
        return (
          <ListingCard
            key={l.id}
            id={l.id}
            title={l.title}
            priceMinor={l.price_minor}
            currencyCode={l.currency_code}
            priceType={l.price_type}
            isReserved={l.is_reserved}
            imageUrl={media ? resolveMediaUrl(media.storage_key, process.env.NEXT_PUBLIC_SUPABASE_URL!) : null}
            isFavorited={favoritedIds.has(l.id)}
            signedIn={signedIn}
            photoCount={sortedMedia.length}
            city={displayCity(location?.city)}
            publishedAt={l.published_at ?? null}
            promoted={(l.boost_rank ?? 0) > 0}
            description={l.description ?? null}
            verified={!!seller?.verified}
            business={seller?.account_type === "business"}
            condition={l.condition_code ?? null}
            chips={l.chips}
            variant={layout === "tiles" ? "tile" : "card"}
          />
        );
      })}
    </div>
  );
}
