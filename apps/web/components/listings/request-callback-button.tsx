"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { PhoneIncoming } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { requestCallback } from "@/app/listings/callback-action";

export function RequestCallbackButton({ listingId, title, signedIn }: { listingId: string; title: string; signedIn: boolean }) {
  const t = useTranslations("Listing");
  const [state, setState] = useState<"idle" | "sent" | "phone" | "limit" | "failed">("idle");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!signedIn) {
    return (
      <Link href="/login" className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#008200] px-4 text-sm font-medium text-[#008200] hover:bg-[#008200]/5">
        <PhoneIncoming className="size-4" />
        {t("requestCallback")}
      </Link>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="outline"
        disabled={pending || state === "sent"}
        onClick={() =>
          startTransition(async () => {
            // {phone} stays literal here; the server fills in the buyer's number from their profile.
            const result = await requestCallback(listingId, t("callbackMessage", { title, phone: "{phone}" }));
            if (result.ok) {
              setConversationId(result.conversationId);
              setState("sent");
            } else setState(result.error === "signin" ? "failed" : result.error);
          })
        }
        className="gap-1.5 border-[#008200] text-[#008200] hover:bg-[#008200]/5"
      >
        <PhoneIncoming className="size-4" />
        {state === "sent" ? t("callbackSent") : t("requestCallback")}
      </Button>
      {state === "sent" && conversationId && (
        <Link href={`/messages?c=${conversationId}`} className="text-xs text-muted-foreground underline">
          {t("callbackSeeChat")}
        </Link>
      )}
      {state === "phone" && (
        <p className="text-xs text-destructive">
          {t("callbackNeedPhone")}{" "}
          <Link href="/my-account/profile/edit" className="underline">
            {t("callbackAddPhone")}
          </Link>
        </p>
      )}
      {state === "limit" && <p className="text-xs text-destructive">{t("callbackLimit")}</p>}
      {state === "failed" && <p className="text-xs text-destructive">{t("callbackFailed")}</p>}
    </div>
  );
}
