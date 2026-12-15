"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export function CopyLinkButton({ url, labels, className }: { url: string; labels: { copy: string; copied: string; copyFallback: string }; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt(labels.copyFallback, url);
        }
      }}
      className={cn(
        "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#008200] px-3 text-sm font-semibold text-white transition-colors hover:bg-[#006800] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008200]",
        className
      )}
    >
      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      <span aria-live="polite">{copied ? labels.copied : labels.copy}</span>
    </button>
  );
}
