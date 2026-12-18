import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { introFilmFor } from "@/lib/intro-film";
import { ArrowRight } from "lucide-react";
import { getSitePulse, pulseToShow } from "@/lib/site-pulse";
import { ShareVideo } from "@/components/share-video";

// "Our story" on the homepage: why MarketitNow exists (good things get a second life instead of
// going in the bin), the owner's intro film, and real counts only once they're big enough
// (lib/site-pulse.ts).
export async function StorySection() {
  const [t, pulse, locale] = await Promise.all([getTranslations("Home"), getSitePulse(), getLocale()]);
  const film = introFilmFor(locale);
  const shown = pulseToShow(pulse);
  const points = [1, 2, 3].map((n) => ({ title: t(`storyPoint${n}Title`), body: t(`storyPoint${n}Body`) }));
  return (
    <section aria-labelledby="story-title" data-testid="story-section" className="border-t bg-brand-green/5">
      <div className="mx-auto grid w-full max-w-5xl items-center gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto] lg:px-8">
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
          <ul className="mt-6 flex flex-col gap-4">
            {points.map((p) => (
              <li key={p.title} className="border-s-4 border-brand-green ps-4">
                <p className="font-semibold">{p.title}</p>
                <p className="text-sm text-muted-foreground">{p.body}</p>
              </li>
            ))}
          </ul>
          <Link href="/about" className="mt-6 inline-flex items-center gap-1.5 font-semibold text-brand-green underline-offset-4 hover:underline">
            {t("storyMore")}
            <ArrowRight className="size-4 rtl:rotate-180" />
          </Link>
        </div>
        {/* Same 10-second film as the About page (720x1280). Tap to play (it has sound), then it loops until paused.
            Nothing downloads until the visitor asks for it. */}
        <div className="mx-auto flex w-full max-w-80 flex-col items-center gap-4">
          <video
            src={film.src}
            poster={film.poster}
            controls
            loop
            playsInline
            preload="none"
            width={720}
            height={1280}
            data-testid="home-video"
            className="aspect-9/16 w-full max-w-64 rounded-2xl bg-black shadow-lg"
          />
          <ShareVideo src={film.src} downloadName={film.downloadName} />
        </div>
      </div>
    </section>
  );
}
