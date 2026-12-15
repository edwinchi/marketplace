import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { QUICK_SELL } from "@/lib/quick-sell";

// Homepage "What do you want to sell?" row: the posting shortcuts, each opening step 1 of a new
// ad with its category already chosen. Swipes sideways on phones.
export async function QuickSellRow() {
  const p = await getTranslations("PostAd");
  const tiles = [{ key: "cars", icon: "automobile", label: p("sellCar") }, ...QUICK_SELL.map((q) => ({ key: q.key, icon: q.icon, label: p(q.label) }))];
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-sm font-semibold">{p("whatToSell")}</h2>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {tiles.map((tile) => (
          <Link
            key={tile.key}
            href={`/listings/new?quick=${tile.key}`}
            className="flex w-28 shrink-0 flex-col items-center gap-1.5 rounded-xl border bg-card p-2.5 text-center text-xs font-medium transition-transform duration-150 hover:-translate-y-0.5 hover:border-[#008200]/40 hover:bg-[#008200]/5"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/icons/cat/${tile.icon}.png`} alt="" width={36} height={36} loading="lazy" className="size-9 object-contain" />
            <span className="line-clamp-2 leading-tight">{tile.label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
