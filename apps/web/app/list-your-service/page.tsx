import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BadgeCheck, MessageCircle, Search } from "lucide-react";
import { ListYourServiceForm } from "@/components/list-your-service-form";
import { RouteMessages } from "@/components/route-messages";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { TradeLinks } from "@/components/trade-signup-promo";
import { getTradeLinks } from "@/lib/trade-links";
import { breadcrumbSlugPath } from "@/lib/slug";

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
  const { root } = await getTradeLinks();
  const crumbs = [...(root ? [root] : []), { id: "list-your-service", name: t("breadcrumb") }];
  // BreadcrumbList structured data, like the category pages: Home > Services > List your service.
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://marketitnow.net/" },
      ...(root ? [{ "@type": "ListItem", position: 2, name: root.name, item: `https://marketitnow.net/categories/${breadcrumbSlugPath([], root.name, root.id)}` }] : []),
      { "@type": "ListItem", position: root ? 3 : 2, name: t("breadcrumb"), item: "https://marketitnow.net/list-your-service" },
    ],
  };
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }} />
      <Breadcrumbs path={crumbs} />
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
      <section className="mt-6 rounded-lg border bg-card p-4">
        <h2 className="text-sm font-semibold">{t("whereFoundTitle")}</h2>
        <p className="mt-1 mb-3 text-sm text-muted-foreground">{t("whereFoundIntro")}</p>
        <TradeLinks />
      </section>
      <div className="mt-8"><RouteMessages namespaces={["ListYourService"]}><ListYourServiceForm /></RouteMessages></div>
    </div>
  );
}
