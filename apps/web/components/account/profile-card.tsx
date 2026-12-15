import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Phone, Settings, Store } from "lucide-react";
import { avatarUrl, initials, type AccountProfile } from "@/lib/account-profile";

// Top of the account sidebar: photo, name, how long they've been here, quick links to the public
// shop and to Settings, and an "Add phone number" nudge while none is set.
export async function ProfileCard({ p }: { p: AccountProfile }) {
  const [t, locale] = await Promise.all([getTranslations("AccountCard"), getLocale()]);
  const url = avatarUrl(p.avatarPath);
  const since = new Date(p.createdAt).toLocaleDateString(locale, { month: "long", year: "numeric" });

  return (
    <div className="relative mb-6 overflow-hidden rounded-2xl bg-card p-4 text-center shadow-sm ring-1 ring-foreground/10">
      <div aria-hidden className="absolute inset-x-0 top-0 h-14 bg-linear-to-r from-[#082040] via-[#046637] to-[#008848]" />
      <Link
        href="/settings"
        aria-label={t("settings")}
        className="absolute end-2 top-2 grid size-8 place-items-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
      >
        <Settings className="size-4" />
      </Link>
      <div className="relative mx-auto mt-3 grid size-20 place-items-center overflow-hidden rounded-full bg-[#e8eef6] text-xl font-semibold text-[#082040] ring-4 ring-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt="" className="size-full object-cover" /> : initials(p.displayName)}
      </div>
      <p className="mt-2 truncate text-base font-semibold">{p.displayName}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {p.isNew ? (
          <span className="inline-flex items-center rounded-full bg-[#e89818]/15 px-2 py-0.5 font-medium text-[#8a5a00]">{t("newHere")}</span>
        ) : (
          t("memberSince", { date: since })
        )}
      </p>
      {!p.phoneNumber && (
        <Link href="/settings/phone" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold tracking-wide text-brand-green uppercase hover:underline">
          <Phone className="size-3.5" /> {t("addPhone")}
        </Link>
      )}
      <Link
        href={`/shop/${p.username}`}
        className="mt-3 flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#008848] text-sm font-medium text-[#008848] transition-colors hover:bg-[#008848]/5"
      >
        <Store className="size-4" /> {t("myShop")}
      </Link>
    </div>
  );
}
