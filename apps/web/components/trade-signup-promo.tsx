import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, Wrench } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getTradeLinks } from "@/lib/trade-links";

/** The trades customers can browse, as small links; the current category is left out. */
export async function TradeLinks({ currentId }: { currentId?: string }) {
  const { links } = await getTradeLinks();
  return (
    <ul className="flex flex-wrap gap-2">
      {links.filter((l) => l.id !== currentId).map((l) => (
        <li key={l.id}>
          <Link href={l.href} className="inline-block rounded-full border bg-card px-3 py-1 text-xs text-foreground/85 transition-colors hover:border-brand-green hover:text-brand-green">
            {l.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** On the services and miscellaneous category pages: invites tradespeople to get a free listing. */
export async function TradeSignupPromo({ currentId }: { currentId?: string }) {
  const t = await getTranslations("ListYourService");
  return (
    <aside aria-label={t("promoTitle")} className="mb-5 flex flex-col gap-4 rounded-xl border border-brand-green/30 bg-brand-green/5 p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-semibold">
          <Wrench className="size-4 shrink-0 text-brand-green" aria-hidden />
          {t("promoTitle")}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{t("promoText")}</p>
        <div className="mt-3"><TradeLinks currentId={currentId} /></div>
      </div>
      <Link href="/list-your-service" className={buttonVariants({ className: "shrink-0 gap-1.5 bg-brand-green text-white hover:bg-brand-green/90" })}>
        {t("promoCta")}
        <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
      </Link>
    </aside>
  );
}
