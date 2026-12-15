import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ListenButton } from "@/components/listen-button";

export type PolicyKey = "cookies" | "billing" | "candidates" | "copyright";

type Section = { title: string; body: string };

export async function policyMetadata(key: PolicyKey): Promise<Metadata> {
  const t = await getTranslations("Policies");
  return { title: `${t(`${key}.title`)} — MarketitNow`, description: t(`${key}.metaDescription`) };
}

// Paragraphs are split on blank lines; a paragraph whose lines all start with "• " renders as a list.
function Body({ text }: { text: string }) {
  return (
    <>
      {text.split("\n\n").map((block, i) => {
        const lines = block.split("\n");
        if (lines.every((l) => l.startsWith("• "))) {
          return (
            <ul key={i} className="flex list-disc flex-col gap-1.5 ps-5">
              {lines.map((l) => (
                <li key={l}>{l.slice(2)}</li>
              ))}
            </ul>
          );
        }
        return <p key={i}>{block}</p>;
      })}
    </>
  );
}

export async function PolicyPage({ policy }: { policy: PolicyKey }) {
  const t = await getTranslations("Policies");
  const sections = t.raw(`${policy}.sections`) as Section[];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t(`${policy}.title`)}</h1>
        <ListenButton />
      </div>
      <p className="mb-1 text-xs text-muted-foreground">{t("common.updated")}</p>
      <p className="mb-6 rounded-md border border-dashed p-3 text-sm text-muted-foreground">{t("common.disclaimer")}</p>
      <p className="mb-8 text-sm text-muted-foreground">{t(`${policy}.intro`)}</p>

      <div className="flex flex-col gap-8 text-sm text-muted-foreground">
        {sections.map((s, i) => (
          <section key={s.title}>
            <h2 className="mb-2 text-base font-semibold text-foreground">
              {i + 1}. {s.title}
            </h2>
            <div className="flex flex-col gap-3">
              <Body text={s.body} />
            </div>
          </section>
        ))}
        <section>
          <h2 className="mb-2 text-base font-semibold text-foreground">{t("common.contactTitle")}</h2>
          <p>{t("common.contactBody")}</p>
          <p className="mt-3">
            <Link href="/feedback" className="font-medium text-brand-green hover:underline">/feedback</Link>
            {" · "}
            <a href="mailto:getsupport@marketitnow.net" className="font-medium text-brand-green hover:underline">getsupport@marketitnow.net</a>
          </p>
        </section>
      </div>
    </div>
  );
}
