"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { User, Heart, Handshake, List, LogOut, Search, UserCheck, Eye, Receipt, Sparkles, BarChart3, Store, MessageSquareHeart, Users, LineChart, Settings, CircleHelp, Coins } from "lucide-react";
import { signOut } from "@/app/auth/signout/actions";
import { Button } from "@/components/ui/button";

const NAV_GROUPS = [
  {
    groupKey: "selling" as const,
    items: [
      { href: "/my-account/my-listings", key: "myListings" as const, icon: List },
      { href: "/my-account/performance", key: "performance" as const, icon: LineChart },
      { href: "/my-account/feedback", key: "feedback" as const, icon: MessageSquareHeart },
      { href: "/my-account/followers", key: "followers" as const, icon: Users },
      { href: "/my-account/seller-insights", key: "sellerInsights" as const, icon: BarChart3 },
      { href: "/my-account/business", key: "business" as const, icon: Store },
    ],
  },
  {
    groupKey: "account" as const,
    items: [
      { href: "/my-account/profile", key: "profile" as const, icon: User },
      { href: "/settings", key: "settings" as const, icon: Settings },
      { href: "/my-account/referrals", key: "makeMoney" as const, icon: Coins },
      { href: "/my-account/ai-features", key: "aiFeatures" as const, icon: Sparkles },
      { href: "/help", key: "faq" as const, icon: CircleHelp },
    ],
  },
  {
    groupKey: "buying" as const,
    items: [
      { href: "/my-account/favorites", key: "favorites" as const, icon: Heart },
      { href: "/my-account/bids", key: "bids" as const, icon: Handshake },
      { href: "/my-account/saved-searches", key: "savedSearches" as const, icon: Search },
      { href: "/my-account/favorite-sellers", key: "preferredSellers" as const, icon: UserCheck },
      { href: "/my-account/recently-viewed", key: "recentlyViewed" as const, icon: Eye },
      { href: "/my-account/transactions", key: "transactions" as const, icon: Receipt },
    ],
  },
] as const;

// Client Component specifically so usePathname() can drive the active-state highlight — the
// layout itself stays a Server Component for the auth check.
export function AccountSidebar({ card }: { card?: React.ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations("AccountSidebar");

  return (
    <>
      {card}
      <nav className="flex flex-col gap-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.groupKey}>
            <p className="mb-1.5 px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t(group.groupKey)}</p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex items-center gap-2 rounded-md py-1.5 pr-2 pl-3 text-sm transition-all duration-150 ease-out ${
                        active
                          ? "bg-[#008848]/10 font-medium text-[#046637]"
                          : "text-foreground hover:translate-x-0.5 hover:bg-brand-green/10 hover:text-foreground"
                      }`}
                    >
                      <span
                        className={`absolute inset-y-1 left-0 w-0.5 rounded-full bg-[#008848] transition-opacity duration-150 ${
                          active ? "opacity-100" : "opacity-0"
                        }`}
                      />
                      <item.icon
                        className={`size-4 shrink-0 transition-colors duration-150 ${
                          active ? "text-brand-green" : "text-muted-foreground group-hover:text-foreground"
                        }`}
                      />
                      <span className="truncate">{t(item.key)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <form action={signOut}>
          <Button
            variant="ghost"
            size="sm"
            type="submit"
            className="w-full justify-start gap-2 px-2 text-muted-foreground transition-colors duration-150 hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="size-4" />
            {t("signOut")}
          </Button>
        </form>
      </nav>
    </>
  );
}
