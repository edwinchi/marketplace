"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { compressImageFile } from "@/lib/image";

// The hosting platform refuses request bodies over ~4.5 MB before our code runs, so the photo is
// shrunk in the browser first (a profile photo shows at 96px; ~300 KB is plenty). A file the
// browser can't shrink and that is still too big is refused here, with the same message the
// server would give, instead of the form silently failing.
const MAX_SEND_BYTES = 4 * 1024 * 1024;

// Profile photo picker with an instant local preview. Submits with the surrounding form
// (name="avatar"; "remove_avatar" when the user removes the current photo).
export function AvatarField({ url, initials, labels }: { url: string | null; initials: string; labels: { changePhoto: string; removePhoto: string; photoHint: string; photoError: string } }) {
  const t = (k: keyof typeof labels) => labels[k];
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(url);
  const [removed, setRemoved] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => () => {
    if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative">
        <div className="grid size-24 place-items-center overflow-hidden rounded-full bg-[#082040]/10 text-2xl font-semibold text-[#082040] ring-4 ring-background outline-1 outline-foreground/10">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
          {preview ? <img src={preview} alt="" className="size-full object-cover" /> : initials}
        </div>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="absolute -end-1 -bottom-1 grid size-9 place-items-center rounded-full bg-background text-foreground shadow-md ring-1 ring-foreground/10 transition-colors hover:bg-muted"
          aria-label={t("changePhoto")}
        >
          <Camera className="size-4" />
        </button>
      </div>
      <input
        ref={input}
        type="file"
        name="avatar"
        accept="image/jpeg,image/png,image/webp,image/heic"
        className="sr-only"
        onChange={async (e) => {
          const el = e.currentTarget;
          const original = el.files?.[0];
          if (!original) return;
          setError(false);
          // Save stays disabled while the photo shrinks, so the full-size original can't be sent.
          const submits = el.form ? Array.from(el.form.querySelectorAll<HTMLButtonElement>('button[type="submit"]')) : [];
          submits.forEach((btn) => (btn.disabled = true));
          const f = await compressImageFile(original).finally(() => submits.forEach((btn) => (btn.disabled = false)));
          if (f.size > MAX_SEND_BYTES) {
            el.value = "";
            setError(true);
            return;
          }
          if (f !== original) {
            const dt = new DataTransfer();
            dt.items.add(f);
            el.files = dt.files;
          }
          setPreview(URL.createObjectURL(f));
          setRemoved(false);
        }}
      />
      {removed && <input type="hidden" name="remove_avatar" value="on" />}
      {preview && (
        <button
          type="button"
          onClick={() => {
            setPreview(null);
            setRemoved(true);
            if (input.current) input.current.value = "";
          }}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-destructive"
        >
          <Trash2 className="size-3.5" /> {t("removePhoto")}
        </button>
      )}
      {error && (
        <p role="alert" className="text-center text-xs text-destructive">
          {t("photoError")}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("photoHint")}</p>
    </div>
  );
}
