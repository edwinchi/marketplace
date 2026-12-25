import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BadgeCheck, MessageCircle, Search } from "lucide-react";
import { ListYourServiceForm } from "@/components/list-your-service-form";
import { RouteMessages } from "@/components/route-messages";

// Free listings for local trades (owner, 2026-12-25): plumbers, carpenters, electricians, handymen and
// other hands-on services. Five quick questions, then the owner gets in touch to set the listing up.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ListYourService");
  return { title: t("metaTitle"), description: t("metaDescription"), alternates: { canonical: "/list-your-service" } };
}

export default async function ListYourServicePage() {
  const t = await getTranslations("ListYourService");
  const points = [
    { icon: Search, text: t("point1") },
    { icon: MessageCircle, text: t("point2") },
    { icon: BadgeCheck, text: t("point3") },
  ];
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:py-14">
      <p className="text-xs font-bold uppercase tracking-wider text-brand-green">{t("eyebrow")}</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">{t("title")}</h1>
      <p className="mt-3 text-muted-foreground">{t("intro")}</p>
      <ul className="mt-6 grid gap-3 sm:grid-cols-3">
        {points.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-start gap-2 rounded-lg border bg-card p-3 text-sm">
            <Icon className="mt-0.5 size-4 shrink-0 text-brand-green" aria-hidden />{text}
          </li>
        ))}
      </ul>
      <div className="mt-8"><RouteMessages namespaces={["ListYourService"]}><ListYourServiceForm /></RouteMessages></div>
    </div>
  );
}
