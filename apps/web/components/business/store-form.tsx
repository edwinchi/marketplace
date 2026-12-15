"use client";

import { useState } from "react";
import { shrinkFileInput } from "@/lib/shrink-files";
import { DOCUMENT_TYPES, MAX_DOCUMENT_BYTES } from "@/lib/upload-safety";
import { createClient } from "@/lib/supabase/client";
import { useLocale } from "next-intl";
import { fill, type Labels } from "@/lib/labels-client";
import { FileCheck2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_STORE_PHOTOS, WEEKDAYS, type BusinessStore, type Weekday } from "@/lib/business-stores";
import { deleteStore, saveStore } from "@/app/my-account/business/store-actions";
import { cn } from "@/lib/utils";

// 2024-01-01 was a Monday: localised short and long weekday names without a translation table.
const dayIndex: Record<Weekday, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
function dayName(day: Weekday, locale: string, style: "short" | "long") {
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, dayIndex[day])));
}

// One store's form (new when `store` is absent). The time zone comes from the seller's browser so
// "Open now" on their ads is judged in the shop's own local time. `returnTo` says which page the
// seller comes back to after saving (Settings or the Business page).
export function StoreForm({
  store,
  photoUrls,
  returnTo,
  labels,
}: {
  store?: BusinessStore;
  photoUrls?: Record<string, string>;
  returnTo?: "/settings/business/stores";
  labels: Labels;
}) {
  const t = (k: string, vars?: Record<string, string | number>) => fill(labels[k] ?? k, vars);
  const locale = useLocale();
  const formId = store?.id ?? "new";
  const [closed, setClosed] = useState<Record<Weekday, boolean>>(
    () => Object.fromEntries(WEEKDAYS.map((d) => [d, store ? !store.opening_hours[d] : d === "sat" || d === "sun"])) as Record<Weekday, boolean>,
  );
  const keptPhotos = store?.photo_keys ?? [];
  const [photoError, setPhotoError] = useState(false);
  const [doc, setDoc] = useState<{ state: "idle" | "uploading" | "done" | "error" | "invalid"; key: string }>({ state: "idle", key: "" });

  // A PDF can't be shrunk, and the form itself can't carry more than ~4.5 MB (see
  // lib/shrink-files.ts), so the document is uploaded straight from the browser into the seller's
  // own folder of the private business-docs bucket (its storage policies and size/type limits
  // apply), and only its path is sent with the form. Save waits while it uploads.
  async function uploadDoc(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return setDoc({ state: "idle", key: "" });
    const ext = DOCUMENT_TYPES[file.type.toLowerCase()];
    if (!ext || file.size > MAX_DOCUMENT_BYTES) {
      input.value = "";
      return setDoc({ state: "invalid", key: "" });
    }
    const submits = input.form ? Array.from(input.form.querySelectorAll<HTMLButtonElement>('button[type="submit"]')) : [];
    submits.forEach((b) => (b.disabled = true));
    setDoc({ state: "uploading", key: "" });
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error("signed out");
      const key = `${data.user.id}/stores/docs/registration-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("business-docs").upload(key, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      setDoc({ state: "done", key });
    } catch {
      input.value = "";
      setDoc({ state: "error", key: "" });
    } finally {
      submits.forEach((b) => (b.disabled = false));
    }
  }
  const field = "flex flex-col gap-1.5";

  return (
    <div className="rounded-2xl border bg-card p-4 sm:p-5">
      <form
        action={saveStore}
        onSubmit={(e) => {
          const tz = e.currentTarget.elements.namedItem("timezone");
          if (!store && tz instanceof HTMLInputElement) tz.value = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        }}
        className="flex flex-col gap-4"
      >
        {store && <input type="hidden" name="id" value={store.id} />}
        {returnTo && <input type="hidden" name="return_to" value={returnTo} />}
        <input type="hidden" name="timezone" defaultValue={store?.timezone ?? "UTC"} />

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{t("photos", { max: MAX_STORE_PHOTOS })}</p>
          <div className="flex flex-wrap gap-3">
            {keptPhotos.map((key) => (
              <label key={key} className="group relative block cursor-pointer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrls?.[key]} alt="" className="size-20 rounded-xl object-cover ring-1 ring-foreground/10" />
                <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <input type="checkbox" name="keep_photo" value={key} defaultChecked className="accent-[#008848]" /> {t("keep")}
                </span>
              </label>
            ))}
            <label className="grid size-20 cursor-pointer place-items-center rounded-xl bg-[#008848]/10 text-[#008848] transition-colors hover:bg-[#008848]/15">
              <Plus className="size-6" />
              <span className="sr-only">{t("addPhotos")}</span>
              <input
                type="file"
                name="photos"
                accept="image/jpeg,image/png,image/webp,image/heic"
                multiple
                className="sr-only"
                onChange={async (e) => {
                  setPhotoError(false);
                  if (!(await shrinkFileInput(e.currentTarget))) setPhotoError(true);
                }}
              />
            </label>
          </div>
          {photoError && (
            <p role="alert" className="text-xs text-destructive">
              {t("photoError")}
            </p>
          )}
          <p className="text-xs text-muted-foreground">{t("photosHint")}</p>
        </div>

        <div className={field}>
          <Label htmlFor={`name-${formId}`}>{t("name")}</Label>
          <Input id={`name-${formId}`} name="name" maxLength={80} defaultValue={store?.name ?? ""} placeholder={t("namePlaceholder")} className="h-11" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className={field}>
            <Label htmlFor={`region-${formId}`}>{t("region")}</Label>
            <Input id={`region-${formId}`} name="region" defaultValue={store?.region ?? ""} placeholder="Lagos State" className="h-11" />
          </div>
          <div className={field}>
            <Label htmlFor={`city-${formId}`}>{t("city")} *</Label>
            <Input id={`city-${formId}`} name="city" required defaultValue={store?.city ?? ""} placeholder="Mushin" className="h-11" />
          </div>
        </div>
        <div className={field}>
          <Label htmlFor={`address-${formId}`}>{t("address")} *</Label>
          <Input id={`address-${formId}`} name="address" required defaultValue={store?.address ?? ""} placeholder="Block 1, Mechanic Village" className="h-11" />
        </div>
        <div className={field}>
          <Label htmlFor={`directions-${formId}`}>{t("directions")}</Label>
          <Textarea id={`directions-${formId}`} name="directions" rows={2} defaultValue={store?.directions ?? ""} placeholder={t("directionsPlaceholder")} />
        </div>
        <div className={field}>
          <Label htmlFor={`maps-${formId}`}>{t("mapsLink")}</Label>
          <Input id={`maps-${formId}`} name="maps_url" type="url" inputMode="url" defaultValue={store?.maps_url ?? ""} placeholder="https://maps.app.goo.gl/…" className="h-11" dir="ltr" />
          <p className="text-xs text-muted-foreground">{t("mapsHint")}</p>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t("hours")}</legend>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("workingDays")}>
            {WEEKDAYS.map((day) => (
              <label
                key={day}
                className={cn(
                  "cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors select-none",
                  !closed[day] ? "border-[#008848] bg-[#008848]/10 text-[#046637]" : "text-muted-foreground hover:bg-muted"
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={!closed[day]}
                  onChange={(e) => setClosed((c) => ({ ...c, [day]: !e.target.checked }))}
                />
                {dayName(day, locale, "short")}
              </label>
            ))}
          </div>
          <div className="mt-1 flex flex-col gap-1.5">
            {WEEKDAYS.filter((d) => !closed[d]).map((day) => (
              <div key={day} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-24 text-muted-foreground">{dayName(day, locale, "long")}</span>
                <Input type="time" name={`${day}_open`} defaultValue={store?.opening_hours[day]?.open ?? "09:00"} className="h-9 w-28" aria-label={t("opens", { day: dayName(day, locale, "long") })} />
                <span className="text-muted-foreground">–</span>
                <Input type="time" name={`${day}_close`} defaultValue={store?.opening_hours[day]?.close ?? "18:00"} className="h-9 w-28" aria-label={t("closes", { day: dayName(day, locale, "long") })} />
              </div>
            ))}
            {WEEKDAYS.filter((d) => closed[d]).map((day) => (
              <input key={day} type="hidden" name={`${day}_closed`} value="on" />
            ))}
          </div>
        </fieldset>

        <div className="rounded-xl border p-4">
          <p className="text-sm font-medium">{t("registration")}</p>
          <p className="mt-1 text-xs/5 text-muted-foreground">{t("registrationHint")}</p>
          {store?.has_registration_doc && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[#046637]">
              <FileCheck2 className="size-4" /> {t("registrationOnFile")}
            </p>
          )}
          <Input
            type="file"
            aria-label={t("registration")}
            accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
            className="mt-3 h-auto py-1.5"
            onChange={(e) => uploadDoc(e.currentTarget)}
          />
          <input type="hidden" name="registration_doc_key" value={doc.key} />
          {doc.state === "uploading" && <p className="mt-2 text-xs text-muted-foreground">{t("docUploading")}</p>}
          {doc.state === "done" && <p className="mt-2 text-xs font-medium text-[#046637]">{t("docUploaded")}</p>}
          {(doc.state === "invalid" || doc.state === "error") && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {t(doc.state === "invalid" ? "docInvalid" : "docFailed")}
            </p>
          )}
        </div>

        <Button type="submit" className="h-11 w-full">{store ? t("save") : t("add")}</Button>
      </form>
      {store && (
        <form action={deleteStore} className="mt-2 text-center">
          <input type="hidden" name="id" value={store.id} />
          {returnTo && <input type="hidden" name="return_to" value={returnTo} />}
          <Button type="submit" variant="ghost" size="sm" className="gap-1.5 text-destructive">
            <Trash2 className="size-4" /> {t("remove")}
          </Button>
        </form>
      )}
    </div>
  );
}
