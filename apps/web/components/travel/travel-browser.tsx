"use client";

import { useMemo, useState, useTransition } from "react";
import { MapPin, Ticket, Package, MessageCircle } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { agenciesFor } from "@/lib/travel";
import { requestTravel } from "@/app/travel/actions";

type Agency = { id: string; name: string; cities: string[]; language: "en" | "fr" };
type Labels = Record<string, string>;

// /travel: pick a route, then book a seat or send a parcel with one company. The form's request is
// turned into a WhatsApp link on the server (app/travel/actions.ts); the last step is a plain
// "Open WhatsApp" link the traveller taps, so no pop-up blocker gets in the way.
export function TravelBrowser({ agencies, cities, labels, countLabel }: { agencies: Agency[]; cities: string[]; labels: Labels; countLabel: string }) {
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [open, setOpen] = useState<{ agency: Agency; kind: "booking" | "parcel" } | null>(null);
  const shown = useMemo(() => agenciesFor(agencies, from, to), [agencies, from, to]);
  const items = [{ value: "", label: labels.anyCity }, ...cities.map((c) => ({ value: c, label: c }))];
  const t = (k: string, vars: Record<string, string> = {}) => Object.entries(vars).reduce((s, [a, b]) => s.replace(`{${a}}`, b), labels[k] ?? k);

  const citySelect = (label: string, value: string | null, set: (v: string | null) => void, testid: string) => (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value ?? ""} items={items} onValueChange={(v) => set(v ? String(v) : null)}>
        <SelectTrigger className="h-11 w-full" aria-label={label} data-testid={testid}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((i) => (
            <SelectItem key={i.value || "any"} value={i.value}>
              {i.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <div>
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm sm:flex-row sm:items-end">
        {citySelect(labels.from, from, setFrom, "travel-from")}
        {citySelect(labels.to, to, setTo, "travel-to")}
      </div>
      <p className="mt-4 mb-3 text-sm font-medium text-muted-foreground" data-testid="travel-count">{from || to ? `${shown.length} / ${countLabel}` : countLabel}</p>

      {shown.length ? (
        <ul className="grid gap-4 sm:grid-cols-2" data-testid="travel-agencies">
          {shown.map((a) => (
            <li key={a.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm" data-testid="travel-agency">
              <h2 className="text-lg font-semibold">{a.name}</h2>
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <MapPin className="size-3.5" aria-hidden /> {labels.serves}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {a.cities.map((c) => (
                    <span key={c} className={`rounded-full px-2.5 py-0.5 text-xs ${c === from || c === to ? "bg-[#008200] text-white" : "bg-muted"}`}>
                      {c}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <Button className="h-11 flex-1 gap-1.5" onClick={() => setOpen({ agency: a, kind: "booking" })}>
                  <Ticket className="size-4" aria-hidden /> {labels.bookSeat}
                </Button>
                <Button variant="outline" className="h-11 flex-1 gap-1.5" onClick={() => setOpen({ agency: a, kind: "parcel" })}>
                  <Package className="size-4" aria-hidden /> {labels.sendParcel}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed p-8 text-center text-muted-foreground" data-testid="travel-none">{labels.none}</p>
      )}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          {open && <RequestForm key={`${open.agency.id}-${open.kind}`} agency={open.agency} kind={open.kind} from={from} to={to} cities={cities} labels={labels} t={t} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RequestForm({ agency, kind, from, to, cities, labels, t }: { agency: Agency; kind: "booking" | "parcel"; from: string | null; to: string | null; cities: string[]; labels: Labels; t: (k: string, v?: Record<string, string>) => string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({ from: from && agency.cities.includes(from) ? from : "", to: to && agency.cities.includes(to) ? to : "", passengers: "1", service: "classic" });
  const set = (k: string) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [k]: e.target.value }));
  const today = new Date().toISOString().slice(0, 10);
  const routeCities = agency.cities.length ? agency.cities : cities;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await requestTravel(kind, agency.id, values);
      if (r.ok) setUrl(r.url);
      else setError(labels[r.error ? `err_${r.error}` : `err_${r.field}`] ?? labels.err_agency);
    });
  };

  const cityField = (k: "from" | "to", label: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`tr-${k}`}>{label}</Label>
      <Select value={values[k] ?? ""} items={routeCities.map((c) => ({ value: c, label: c }))} onValueChange={(v) => setValues((x) => ({ ...x, [k]: String(v ?? "") }))}>
        <SelectTrigger id={`tr-${k}`} className="h-11 w-full" data-testid={`form-${k}`}>
          <SelectValue placeholder="—" />
        </SelectTrigger>
        <SelectContent>
          {routeCities.map((c) => (
            <SelectItem key={c} value={c}>
              {c}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  if (url) {
    return (
      <div className="flex flex-col gap-4" data-testid="travel-ready">
        <DialogHeader>
          <DialogTitle>{labels.readyTitle}</DialogTitle>
          <DialogDescription>{t("readyText", { name: agency.name })}</DialogDescription>
        </DialogHeader>
        <a href={url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ className: "h-12 gap-2 bg-[#25D366] text-base text-white hover:bg-[#1ebe5b]" })} data-testid="open-whatsapp">
          <MessageCircle className="size-5" aria-hidden /> {labels.openWhatsApp}
        </a>
        <Button variant="ghost" onClick={() => setUrl(null)}>{labels.edit}</Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" data-testid={`travel-form-${kind}`}>
      <DialogHeader>
        <DialogTitle>{t(kind === "booking" ? "bookingTitle" : "parcelTitle", { name: agency.name })}</DialogTitle>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        {cityField("from", labels.from)}
        {cityField("to", labels.to)}
      </div>
      {kind === "booking" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tr-date">{labels.date}</Label>
              <Input id="tr-date" type="date" min={today} className="h-11" value={values.date ?? ""} onChange={set("date")} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tr-pax">{labels.passengers}</Label>
              <Input id="tr-pax" type="number" min={1} max={60} inputMode="numeric" className="h-11" value={values.passengers} onChange={set("passengers")} required />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tr-time">{labels.time}</Label>
            <Input id="tr-time" className="h-11" placeholder={labels.timePlaceholder} value={values.time ?? ""} onChange={set("time")} />
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">{labels.service}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["classic", "vip"] as const).map((s) => (
                <label key={s} className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border text-sm font-medium ${values.service === s ? "border-[#008200] bg-[#008200]/10 text-[#046637]" : ""}`}>
                  <input type="radio" name="service" value={s} checked={values.service === s} onChange={set("service")} className="sr-only" />
                  {labels[s]}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tr-item">{labels.item}</Label>
          <Input id="tr-item" className="h-11" placeholder={labels.itemPlaceholder} value={values.item ?? ""} onChange={set("item")} required />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tr-name">{labels.name}</Label>
          <Input id="tr-name" className="h-11" autoComplete="name" value={values.name ?? ""} onChange={set("name")} required />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tr-phone">{labels.phone}</Label>
          <Input id="tr-phone" type="tel" className="h-11" autoComplete="tel" value={values.phone ?? ""} onChange={set("phone")} required />
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive" data-testid="travel-error">{error}</p>}
      <Button type="submit" className="h-12 text-base" disabled={pending} data-testid="travel-submit">{labels.submit}</Button>
    </form>
  );
}
