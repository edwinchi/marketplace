import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MessagesSquare } from "lucide-react";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getAccountProfile } from "@/lib/account-profile";
import { getReviews } from "@/lib/reviews";
import { getSiteOrigin } from "@/lib/site-url";
import { ReviewList } from "@/components/account/review-list";
import { CopyLinkButton } from "@/components/settings/copy-link-button";
import { cn } from "@/lib/utils";
import { reviewReplyLabels } from "@/lib/review-reply-labels";

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login");
  const [{ tab }, t, received, sent, p, origin] = await Promise.all([
    searchParams,
    getTranslations("FeedbackPage"),
    getReviews(profile.id, "received"),
    getReviews(profile.id, "sent"),
    getAccountProfile({ id: profile.id }),
    getSiteOrigin(),
  ]);
  const active = tab === "sent" ? "sent" : "received";
  const ts = await getTranslations("Settings");
  const copyLabels = (copy: string) => ({ copy, copied: ts("copied"), copyFallback: ts("copyFallback") });
  const items = active === "sent" ? sent : received;
  const link = `${origin}/experiences/leave-review/${profile.id}`;
  const avg = received.length ? (received.reduce((s, r) => s + r.rating, 0) / received.length).toFixed(1) : null;

  return (
    <section className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-foreground/10">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold">{t("title")}</h1>
          {avg && <p className="text-xs text-muted-foreground">{t("average", { avg, count: received.length })}</p>}
        </div>
        <nav aria-label={t("title")} className="flex gap-1 rounded-xl bg-muted p-1">
          {(["received", "sent"] as const).map((k) => (
            <Link
              key={k}
              href={k === "sent" ? "?tab=sent" : "?"}
              aria-current={active === k ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                active === k ? "bg-background text-[#046637] shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t(k, { count: k === "sent" ? sent.length : received.length })}
            </Link>
          ))}
        </nav>
      </header>
      <div className="px-5 py-6 sm:px-6">
        {p?.reviewsDisabled && (
          <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
            {t("disabledNote")}{" "}
            <Link href="/settings/feedback" className="font-medium text-brand-green hover:underline">{t("disabledLink")}</Link>
          </p>
        )}
        {items.length ? (
          <>
            {active === "received" && <p className="mb-4 text-xs text-muted-foreground">{t("permanentNote")}</p>}
            <ReviewList
              items={items}
              replierName={active === "received" ? p?.displayName : undefined}
              replyLabels={active === "received" ? reviewReplyLabels(t) : undefined}
            />
          </>
        ) : (
          <div className="mx-auto flex max-w-sm flex-col items-center gap-3 py-8 text-center">
            <span className="grid size-16 place-items-center rounded-2xl bg-[#008848]/10 text-[#008848]">
              <MessagesSquare className="size-8" />
            </span>
            <p className="font-medium">{active === "sent" ? t("emptySent") : t("emptyReceived")}</p>
            {active === "received" && (
              <>
                <p className="text-sm text-muted-foreground">{t("askCustomers")}</p>
                <CopyLinkButton url={link} labels={copyLabels(t("copyLink"))} className="h-11 w-full max-w-xs" />
                <p className="text-xs text-muted-foreground">{t("linkNote")}</p>
              </>
            )}
          </div>
        )}
        {items.length > 0 && active === "received" && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 p-4">
            <p className="text-sm text-muted-foreground">{t("askCustomers")}</p>
            <CopyLinkButton url={link} labels={copyLabels(t("copyLink"))} />
          </div>
        )}
      </div>
    </section>
  );
}
