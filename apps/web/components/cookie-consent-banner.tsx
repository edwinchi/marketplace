"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Cookie } from "lucide-react";
import { useTranslations } from "next-intl";
import { getCookieConsent, setCookieConsent, subscribeCookieConsent } from "@/lib/cookie-consent";
import { Button } from "@/components/ui/button";

export function CookieConsentBanner() {
  const t = useTranslations("CookieConsent");
  // "unknown" on the server and during hydration (avoids a flash of the banner on first paint
  // before localStorage is read), then "decided" (hide) or "unset" (show).
  const status = useSyncExternalStore(
    subscribeCookieConsent,
    () => (getCookieConsent() ? "decided" : "unset"),
    () => "unknown",
  );
  // Also hides on click even if storage is blocked (private browsing) and the choice can't persist.
  const [dismissed, setDismissed] = useState(false);

  if (status !== "unset" || dismissed) return null;

  return (
    <div role="region" aria-label={t("label")} className="fixed inset-x-0 bottom-0 z-50 border-t bg-card px-3 py-2.5 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] sm:p-4 print:hidden">
      {/* Compact on phones (two short rows), so the first screen of the site stays visible. */}
      <div className="mx-auto flex w-full max-w-5xl flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <p className="flex items-center gap-2 text-xs leading-snug text-muted-foreground sm:text-sm">
          <Cookie className="hidden size-4 shrink-0 text-primary-ink sm:block" />
          {t("text")}{" "}
          <Link href="/cookies" className="underline hover:text-foreground">{t("learnMore")}</Link>
        </p>
        <div className="flex shrink-0 gap-2 *:flex-1 sm:*:flex-none">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setCookieConsent("rejected");
              setDismissed(true);
            }}
          >
            {t("essentialOnly")}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setCookieConsent("accepted");
              setDismissed(true);
            }}
          >
            {t("acceptAll")}
          </Button>
        </div>
      </div>
    </div>
  );
}
