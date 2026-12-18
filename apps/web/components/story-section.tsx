import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Recycle, Coins, Languages, ArrowRight } from "lucide-react";
import { getSitePulse, pulseToShow } from "@/lib/site-pulse";

// "Our story" on the homepage: why MarketitNow exists (good things get a second life instead of
// going in the bin), with real counts only once they're big enough (lib/site-pulse.ts).
export async function StorySection() {
  const [t, pulse] = await Promise.all([getTranslations("Home"), getSitePulse()]);
  const shown = pulseToShow(pulse);
  const points = [
    { icon: Recycle, title: t("storyPoint1Title"), body: t("storyPoint1Body") },
    { icon: Coins, title: t("storyPoint2Title"), body: t("storyPoint2Body") },
    { icon: Languages, title: t("storyPoint3Title"), body: t("storyPoint3Body") },
  ];
  return (
    <section aria-labelledby="story-title" data-testid="story-section" className="border-t bg-brand-green/5">
      <div className="mx-auto grid w-full max-w-[1600px] gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_1.2fr] lg:px-8">
        <div>
          <p className="text-xs font-semibold tracking-wider text-brand-green uppercase">{t("storyKicker")}</p>
          <h2 id="story-title" className="mt-2 text-2xl font-bold tracking-tight text-balance text-brand-navy sm:text-3xl">{t("storyTitle")}</h2>
          <p className="mt-3 max-w-xl text-pretty text-muted-foreground">{t("storyBody")}</p>
          {(shown.secondLife != null || shown.newThisWeek != null) && (
            <ul className="mt-4 flex flex-wrap gap-2 text-sm font-semibold" data-testid="site-pulse">
              {shown.secondLife != null && <li className="rounded-full bg-brand-green/10 px-3 py-1 text-brand-green">{t("secondLife", { count: shown.secondLife })}</li>}
              {shown.newThisWeek != null && <li className="rounded-full bg-[#e89818]/15 px-3 py-1 text-primary-ink">{t("newThisWeek", { count: shown.newThisWeek })}</li>}
            </ul>
          )}
          <Link href="/about" className="mt-5 inline-flex items-center gap-1.5 font-semibold text-brand-green underline-offset-4 hover:underline">
            {t("storyMore")}
            <ArrowRight className="size-4 rtl:rotate-180" />
          </Link>
        </div>
        <ul className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          {points.map(({ icon: Icon, title, body }) => (
            <li key={title} className="rounded-2xl border bg-card p-5">
              <span className="flex size-10 items-center justify-center rounded-full bg-brand-green/10 text-brand-green">
                <Icon className="size-5" />
              </span>
              <p className="mt-3 font-semibold">{title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
