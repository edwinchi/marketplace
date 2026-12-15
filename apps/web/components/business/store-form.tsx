"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_STORE_PHOTOS, WEEKDAYS, type BusinessStore, type Weekday } from "@/lib/business-stores";
import { deleteStore, saveStore } from "@/app/my-account/business/store-actions";

const DAY_LABEL: Record<Weekday, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

// One store's form (new when `store` is absent). The time zone comes from the seller's browser so
// "Open now" on their ads is judged in the shop's own local time.
export function StoreForm({ store, photoUrls }: { store?: BusinessStore; photoUrls?: Record<string, string> }) {
  const formId = store?.id ?? "new";
  const [closed, setClosed] = useState<Record<Weekday, boolean>>(
    () => Object.fromEntries(WEEKDAYS.map((d) => [d, store ? !store.opening_hours[d] : d === "sun"])) as Record<Weekday, boolean>,
  );
  const keptPhotos = store?.photo_keys ?? [];

  return (
    <div className="rounded-xl border p-4">
      <form
        action={saveStore}
        // The browser's own time zone, read at submit time (a new store) or kept (an existing one).
        onSubmit={(e) => {
          const field = e.currentTarget.elements.namedItem("timezone");
          if (!store && field instanceof HTMLInputElement) field.value = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        }}
        className="flex flex-col gap-4"
      >
        {store && <input type="hidden" name="id" value={store.id} />}
        <input type="hidden" name="timezone" defaultValue={store?.timezone ?? "UTC"} />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`region-${formId}`}>State / region</Label>
            <Input id={`region-${formId}`} name="region" defaultValue={store?.region ?? ""} placeholder="Lagos State" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`city-${formId}`}>City or area *</Label>
            <Input id={`city-${formId}`} name="city" required defaultValue={store?.city ?? ""} placeholder="Mushin" />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`address-${formId}`}>Address *</Label>
          <Input id={`address-${formId}`} name="address" required defaultValue={store?.address ?? ""} placeholder="Block 1, Mechanic Village" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`directions-${formId}`}>Directions (optional)</Label>
          <Textarea id={`directions-${formId}`} name="directions" rows={2} defaultValue={store?.directions ?? ""} placeholder="Coming from Oshodi, stop at Yanitire and ask for Block 1" />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">Opening hours</legend>
          {WEEKDAYS.map((day) => (
            <div key={day} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-24">{DAY_LABEL[day]}</span>
              <label className="flex items-center gap-1.5 text-muted-foreground">
                <input type="checkbox" name={`${day}_closed`} checked={closed[day]} onChange={(e) => setClosed((c) => ({ ...c, [day]: e.target.checked }))} />
                Closed
              </label>
              {!closed[day] && (
                <>
                  <Input type="time" name={`${day}_open`} defaultValue={store?.opening_hours[day]?.open ?? "09:00"} className="h-8 w-28" aria-label={`${DAY_LABEL[day]} opens`} />
                  <span className="text-muted-foreground">–</span>
                  <Input type="time" name={`${day}_close`} defaultValue={store?.opening_hours[day]?.close ?? "18:00"} className="h-8 w-28" aria-label={`${DAY_LABEL[day]} closes`} />
                </>
              )}
            </div>
          ))}
        </fieldset>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Shop photos (up to {MAX_STORE_PHOTOS})</p>
          {keptPhotos.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {keptPhotos.map((key) => (
                <label key={key} className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoUrls?.[key]} alt="" className="size-20 rounded-md object-cover" />
                  <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <input type="checkbox" name="keep_photo" value={key} defaultChecked /> Keep
                  </span>
                </label>
              ))}
            </div>
          )}
          <Input type="file" name="photos" accept="image/*" multiple className="h-auto py-1.5" />
          <p className="text-xs text-muted-foreground">Photos of your shop front, counter or stock help buyers find and trust you.</p>
        </div>

        <div>
          <Button type="submit">{store ? "Save store" : "Add store"}</Button>
        </div>
      </form>
      {store && (
        <form action={deleteStore} className="mt-2">
          <input type="hidden" name="id" value={store.id} />
          <Button type="submit" variant="ghost" size="sm" className="gap-1.5 text-destructive">
            <Trash2 className="size-4" /> Remove this store
          </Button>
        </form>
      )}
    </div>
  );
}
