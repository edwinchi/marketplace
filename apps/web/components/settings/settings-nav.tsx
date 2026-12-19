"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, LogOut } from "lucide-react";
import { signOut } from "@/app/auth/signout/actions";
import { cn } from "@/lib/utils";

type Item = { href: string; key: string; sub?: { href: string; key: string }[] };

const GROUPS: Item[][] = [
  [
    { href: "/settings", key: "personal" },
    {
      href: "/settings/business",
      key: "business",
      sub: [
        { href: "/settings/business", key: "company" },
        { href: "/settings/business/stores", key: "stores" },
        { href: "/settings/business/delivery", key: "delivery" },
      ],
    },
  ],
  [
    { href: "/settings/phone", key: "phone" },
    { href: "/identity/v2/change-email/initiate", key: "email" },
    { href: "/settings/language", key: "language" },
  ],
  [
    { href: "/settings/chats", key: "chats" },
    { href: "/settings/feedback", key: "feedback" },
    { href: "/my-account/preferences/notifications", key: "notifications" },
  ],
  [
    { href: "/settings/password", key: "password" },
    { href: "/settings/delete", key: "delete" },
  ],
];

const ROW = "flex items-center justify-between gap-2 px-4 py-3 text-sm transition-colors hover:bg-brand-green/5 focus-visible:bg-brand-green/10 focus-visible:outline-none";

export function SettingsNav({ labels, partner = false }: { labels: Record<string, string>; partner?: boolean }) {
  const pathname = usePathname();
  const t = (k: string) => labels[k] ?? k;
  const isActive = (href: string) => pathname === href;

  return (
    <nav aria-label={t("title")} className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-foreground/10">
      <p className="bg-muted/60 px-4 py-3 text-sm font-semibold">{t("title")}</p>
      {(partner ? [[{ href: "/settings/buy-links", key: "buyLinks" }], ...GROUPS] : GROUPS).map((group, gi) => (
        <ul key={gi} className="divide-y border-b-8 border-muted/60 last:border-b-0">
          {group.map((item) => {
            const open = item.sub && pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) && !item.sub ? "page" : undefined}
                  className={cn(ROW, (isActive(item.href) && !item.sub) || open ? "font-medium text-[#046637]" : "text-foreground")}
                >
                  {t(item.key)}
                  {item.sub && <ChevronRight className={cn("size-4 text-muted-foreground transition-transform rtl:-scale-x-100", open && "rotate-90 rtl:rotate-90")} />}
                </Link>
                {open && (
                  <ul className="border-t bg-muted/30 py-1">
                    {item.sub!.map((s) => (
                      <li key={s.href}>
                        <Link
                          href={s.href}
                          aria-current={isActive(s.href) ? "page" : undefined}
                          className={cn(
                            "block border-s-2 py-2 ps-6 pe-4 text-sm transition-colors hover:text-foreground",
                            isActive(s.href) ? "border-[#008848] font-medium text-[#046637]" : "border-transparent text-muted-foreground"
                          )}
                        >
                          {t(s.key)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      ))}
      <form action={signOut}>
        <button type="submit" className={cn(ROW, "w-full text-muted-foreground hover:bg-destructive/5 hover:text-destructive")}>
          {t("logout")}
          <LogOut className="size-4" />
        </button>
      </form>
    </nav>
  );
}
