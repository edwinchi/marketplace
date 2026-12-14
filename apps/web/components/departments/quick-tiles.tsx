import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PlusCircle, ShoppingBag, Store, ShieldCheck } from "lucide-react";

// Four big shortcuts above the newest ads: the first things a new visitor wants to know.
export async function QuickTiles() {
  const t = await getTranslations("Departments");
  const tiles = [
    { href: "/listings/new", icon: PlusCircle, label: t("tilePost"), className: "border-[#e89818]/40 bg-[#e89818]/10 text-[#8a5700]" },
    { href: "/welcome#tips", icon: Store, label: t("tileHowToSell"), className: "border-[#1a7f45]/30 bg-[#1a7f45]/8 text-[#166b3a]" },
    { href: "/welcome#buy-sell", icon: ShoppingBag, label: t("tileHowToBuy"), className: "border-[#082040]/20 bg-[#082040]/6 text-[#082040]" },
    { href: "/safety", icon: ShieldCheck, label: t("tileSafety"), className: "border-[#5b3fa8]/25 bg-[#5b3fa8]/8 text-[#47318a]" },
  ];
  return (
    <div className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map(({ href, icon: Icon, label, className }) => (
        <Link
          key={href}
          href={href}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-transform duration-150 hover:-translate-y-0.5 ${className}`}
        >
          <Icon className="size-5 shrink-0" />
          {label}
        </Link>
      ))}
    </div>
  );
}
