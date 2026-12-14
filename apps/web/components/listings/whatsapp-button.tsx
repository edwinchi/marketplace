"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { sellerWhatsappLink } from "@/app/listings/phone-actions";

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4 fill-current">
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.97L2 22l5.17-1.5A9.93 9.93 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.17-1.14l-.3-.18-3.07.9.9-3-.2-.31a8.18 8.18 0 1 1 6.84 3.73Zm4.5-6.12c-.25-.12-1.46-.72-1.69-.8-.23-.09-.39-.13-.56.12-.16.25-.64.8-.78.96-.15.17-.29.19-.54.07a6.7 6.7 0 0 1-1.97-1.22 7.4 7.4 0 0 1-1.37-1.7c-.14-.25 0-.38.11-.5l.37-.44c.13-.15.17-.25.25-.42.08-.16.04-.31-.02-.43-.06-.13-.56-1.35-.77-1.85-.2-.48-.4-.42-.56-.43h-.48a.92.92 0 0 0-.66.31 2.79 2.79 0 0 0-.87 2.07 4.83 4.83 0 0 0 1.02 2.57 11.1 11.1 0 0 0 4.24 3.75c.6.25 1.05.4 1.41.52.6.19 1.13.16 1.56.1.48-.07 1.46-.6 1.67-1.18.2-.58.2-1.07.14-1.18-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  );
}

// Opens a WhatsApp chat with the seller, pre-filled with this ad's title and link. The number is
// fetched on click (sellerWhatsappLink: signed-in, rate-limited), never part of the page.
export function WhatsAppButton({ listingId, title }: { listingId: string; title: string }) {
  const t = useTranslations("Listing");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex w-full flex-col gap-1">
      <Button
        type="button"
        disabled={pending}
        onClick={() => {
          // Opened synchronously so pop-up blockers allow it; pointed at WhatsApp once the link is back.
          const win = window.open("", "_blank");
          startTransition(async () => {
            const result = await sellerWhatsappLink(listingId, t("whatsappMessage", { title, url: window.location.href }));
            if (result.url) {
              if (win) win.location.href = result.url;
              else window.location.href = result.url;
            } else {
              win?.close();
              setError(result.error);
            }
          });
        }}
        className="w-full gap-1.5 bg-[#1a7f45] text-white transition-transform duration-150 hover:-translate-y-0.5 hover:bg-[#166b3a]"
      >
        <WhatsAppIcon />
        {t("whatsapp")}
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
