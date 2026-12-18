import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Camera, MessagesSquare, HeartHandshake, PackagePlus, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ShareVideo } from "@/components/share-video";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("About");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/about" },
    // Link previews on Facebook, WhatsApp and X: the illustration, plus the film for apps that play it.
    openGraph: {
      title: t("metaTitle"),
      description: t("metaDescription"),
      url: "/about",
      type: "website",
      images: [{ url: "/about/story.jpg", width: 1400, height: 740, alt: t("imageAlt") }],
      videos: [{ url: "https://marketitnow.net/about/intro.mp4", width: 720, height: 1280, type: "video/mp4" }],
    },
    twitter: { card: "summary_large_image", title: t("metaTitle"), description: t("metaDescription"), images: ["/about/story.jpg"] },
  };
}

// About us: the story behind MarketitNow (good things get a second life instead of going in the
// bin), the owner's illustration and "more human" intro video, and how it works in three steps.
// The headline lines are real text, not baked into the picture, so they're translated and readable.
export default async function AboutPage() {
  const [t, tHome, tFooter] = await Promise.all([getTranslations("About"), getTranslations("Home"), getTranslations("Footer")]);
  const steps = [
    { icon: Camera, title: t("step1Title"), body: t("step1Body") },
    { icon: MessagesSquare, title: t("step2Title"), body: t("step2Body") },
    { icon: HeartHandshake, title: t("step3Title"), body: t("step3Body") },
  ];
  const points = [1, 2, 3].map((n) => ({ title: tHome(`storyPoint${n}Title`), body: tHome(`storyPoint${n}Body`) }));

  return (
    <div className="flex flex-1 flex-col">
      <section className="mx-auto w-full max-w-5xl px-4 pt-10 text-center sm:px-6">
        <p className="text-xs font-semibold tracking-wider text-brand-green uppercase">{t("kicker")}</p>
        <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-balance text-brand-navy sm:text-6xl">{tHome("heroHeadline")}</h1>
        <Image
          src="/about/story.jpg"
          alt={t("imageAlt")}
          width={1400}
          height={740}
          priority
          sizes="(min-width: 1024px) 1000px, 100vw"
          className="mx-auto mt-6 h-auto w-full max-w-4xl"
        />
        <p className="mx-auto mt-4 max-w-2xl text-lg text-pretty sm:text-xl">{tHome("heroSubtext")}</p>
        <p className="mx-auto mt-5 inline-block rounded-md border-2 border-brand-navy/80 bg-card px-5 py-2 text-lg font-bold shadow-[0_0_0_4px_color-mix(in_oklab,var(--brand-green)_25%,transparent)]">
          {tHome("storyTitle")}
        </p>
      </section>

      <section className="mx-auto grid w-full max-w-5xl items-center gap-8 px-4 py-14 sm:px-6 md:grid-cols-[1fr_auto]">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-brand-navy sm:text-3xl">{t("whyTitle")}</h2>
          <p className="mt-3 text-pretty text-muted-foreground">{tHome("storyBody")}</p>
          <ul className="mt-6 flex flex-col gap-4">
            {points.map((p) => (
              <li key={p.title} className="border-s-4 border-brand-green ps-4">
                <p className="font-semibold">{p.title}</p>
                <p className="text-sm text-muted-foreground">{p.body}</p>
              </li>
            ))}
          </ul>
        </div>
        {/* The owner's 10-second intro film (720x1280). Not autoplayed: it has sound and is 5 MB. */}
        <div className="mx-auto flex w-full max-w-80 flex-col items-center gap-4">
          <video
            src="/about/intro.mp4"
            poster="/about/intro-poster.jpg"
            controls
            playsInline
            preload="none"
            width={720}
            height={1280}
            data-testid="about-video"
            className="aspect-9/16 w-full max-w-72 rounded-2xl bg-black shadow-lg"
          />
          <ShareVideo />
        </div>
      </section>

      <section className="border-t bg-brand-green/5">
        <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6">
          <h2 className="text-center text-2xl font-bold tracking-tight text-brand-navy sm:text-3xl">{t("howTitle")}</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {steps.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="rounded-2xl border bg-card p-5">
                <span className="flex size-10 items-center justify-center rounded-full bg-[#e89818]/15 text-primary-ink">
                  <Icon className="size-5" />
                </span>
                <p className="mt-3 font-semibold">
                  {i + 1}. {title}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/listings/new" className={buttonVariants({ size: "lg", className: "gap-1.5" })}>
              <PackagePlus className="size-4" />
              {t("ctaSell")}
            </Link>
            <Link href="/" className={buttonVariants({ size: "lg", variant: "outline", className: "gap-1.5" })}>
              <Search className="size-4" />
              {t("ctaBrowse")}
            </Link>
          </div>
          <p className="mt-10 text-center text-xs text-muted-foreground">{tFooter("companyLine", { kvk: "89423496" })}</p>
        </div>
      </section>
    </div>
  );
}
