"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Check, Download, Link as LinkIcon, Share2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { FacebookIcon, WhatsAppIcon } from "@/components/listings/save-share-bar";
import { cn } from "@/lib/utils";
import { withSource } from "@/lib/visit-source";

const PAGE = "https://marketitnow.net/about";

const noSubscribe = () => () => {};

// Share buttons under the intro film (homepage and About page).
// - Share: the phone's own share sheet with the video FILE, so it lands in WhatsApp, Facebook,
//   Instagram or TikTok as a real video. Falls back to sharing the link if files can't be shared.
// - WhatsApp / Facebook: the About page link (its preview picture is set in app/about/page.tsx).
// - Copy link, Download: for everything else.
export function ShareVideo({ src, downloadName, className }: { src: string; downloadName: string; className?: string }) {
  const t = useTranslations("ShareVideo");
  const canShare = useSyncExternalStore(noSubscribe, () => typeof navigator.share === "function", () => false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<Promise<File | null> | null>(null);

  // Started on press (pointerdown), so the 3.7 MB file is usually ready by the time the tap ends.
  const loadFile = () => {
    fileRef.current ??= fetch(src)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b ? new File([b], downloadName, { type: "video/mp4" }) : null))
      .catch(() => null);
    return fileRef.current;
  };

  const shareNative = async () => {
    const text = t("text");
    const file = await loadFile();
    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text}\n${withSource(PAGE, "share")}` });
        return;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // the visitor closed the share sheet
    }
    // Some browsers only allow sharing right after the tap: fall back to the link.
    await navigator.share({ text, url: withSource(PAGE, "share") }).catch(() => {});
  };

  const btn = buttonVariants({ variant: "outline", size: "sm", className: "gap-1.5" });
  return (
    <div className={cn("flex flex-col items-center gap-2", className)} data-testid="share-video">
      <p className="text-xs font-semibold text-muted-foreground">{t("label")}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {canShare && (
          <button type="button" onPointerDown={loadFile} onClick={shareNative} className={buttonVariants({ size: "sm", className: "gap-1.5" })}>
            <Share2 className="size-4" />
            {t("share")}
          </button>
        )}
        <a href={`https://wa.me/?text=${encodeURIComponent(`${t("text")}\n${withSource(PAGE, "whatsapp")}`)}`} target="_blank" rel="noopener noreferrer" className={btn}>
          <WhatsAppIcon className="size-4 text-[#25D366]" />
          {t("whatsapp")}
        </a>
        <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(withSource(PAGE, "facebook"))}`} target="_blank" rel="noopener noreferrer" className={btn}>
          <FacebookIcon className="size-4 text-[#1877F2]" />
          {t("facebook")}
        </a>
        <button
          type="button"
          className={btn}
          onClick={() => {
            navigator.clipboard
              ?.writeText(withSource(PAGE, "link"))
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              })
              .catch(() => {});
          }}
        >
          {copied ? <Check className="size-4 text-brand-green" /> : <LinkIcon className="size-4" />}
          {copied ? t("copied") : t("copy")}
        </button>
        <a href={src} download={downloadName} className={btn}>
          <Download className="size-4" />
          {t("download")}
        </a>
      </div>
    </div>
  );
}
