"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";

// Profile photo picker with an instant local preview. Submits with the surrounding form
// (name="avatar"; "remove_avatar" when the user removes the current photo).
export function AvatarField({ url, initials, labels }: { url: string | null; initials: string; labels: { changePhoto: string; removePhoto: string; photoHint: string } }) {
  const t = (k: keyof typeof labels) => labels[k];
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(url);
  const [removed, setRemoved] = useState(false);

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
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setPreview(URL.createObjectURL(f));
            setRemoved(false);
          }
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
      <p className="text-xs text-muted-foreground">{t("photoHint")}</p>
    </div>
  );
}
