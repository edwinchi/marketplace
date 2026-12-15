import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Truck, Trash2 } from "lucide-react";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";
import { getCurrencyForCountry } from "@/lib/countries";
import { formatPrice } from "@/lib/money";
import { saveDelivery, deleteDelivery } from "../../actions";
import { SettingsPanel } from "@/components/settings/settings-panel";
import { FeeField } from "@/components/settings/fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type Option = { id: string; name: string; region: string; days_from: number | null; days_to: number | null; fee_type: string; fee_minor: number | null; currency_code: string | null };

export default async function DeliveryPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login?next=/settings/business/delivery");
  const [{ status }, t, supabase] = await Promise.all([searchParams, getTranslations("Delivery"), createClient()]);
  const [{ data: rows }, { data: me }] = await Promise.all([
    supabase.from("delivery_options").select("id, name, region, days_from, days_to, fee_type, fee_minor, currency_code").eq("profile_id", profile.id).order("created_at"),
    supabase.from("profiles").select("country_code").eq("id", profile.id).maybeSingle(),
  ]);
  const options: Option[] = rows ?? [];
  const currency = getCurrencyForCountry(me?.country_code ?? "NG");
  const feeLabels = { fee: t("fee"), free: t("free"), fixed: t("fixed"), varies: t("varies"), amount: t("amount") };

  const form = (o?: Option) => (
    <form action={saveDelivery} className="flex flex-col gap-4">
      {o && <input type="hidden" name="id" value={o.id} />}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`name-${o?.id ?? "new"}`}>{t("name")} *</Label>
        <Input id={`name-${o?.id ?? "new"}`} name="name" required maxLength={80} defaultValue={o?.name ?? t("namePlaceholder")} className="h-11" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`region-${o?.id ?? "new"}`}>{t("region")} *</Label>
        <Input id={`region-${o?.id ?? "new"}`} name="region" required maxLength={120} defaultValue={o?.region ?? ""} placeholder={t("regionPlaceholder")} className="h-11" />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">{t("days")}</legend>
        <div className="grid grid-cols-2 gap-3">
          <Input name="days_from" type="number" min={0} max={90} inputMode="numeric" defaultValue={o?.days_from ?? ""} placeholder={t("from")} aria-label={t("from")} className="h-11" />
          <Input name="days_to" type="number" min={0} max={90} inputMode="numeric" defaultValue={o?.days_to ?? ""} placeholder={t("to")} aria-label={t("to")} className="h-11" />
        </div>
      </fieldset>
      <FeeField defaultType={o?.fee_type ?? "free"} defaultAmount={o?.fee_minor != null ? String(o.fee_minor / 100) : ""} currency={o?.currency_code ?? currency} labels={feeLabels} />
      <Button type="submit" className="h-11 w-full">{t("save")}</Button>
    </form>
  );

  return (
    <SettingsPanel title={t("title")} icon={<Truck />} status={status}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
        {options.map((o) => (
          <details key={o.id} className="rounded-2xl border">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 wrap-anywhere">
                <span className="block text-sm font-medium">{o.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {o.region}
                  {o.days_from != null && ` · ${t("daysRange", { from: o.days_from, to: o.days_to ?? o.days_from })}`}
                  {" · "}
                  {o.fee_type === "fixed" && o.fee_minor != null ? formatPrice(o.fee_minor, o.currency_code ?? currency, undefined, true) : t(o.fee_type === "varies" ? "varies" : "free")}
                </span>
              </span>
              <span className="text-xs font-medium text-brand-green">{t("edit")}</span>
            </summary>
            <div className="border-t p-4">
              {form(o)}
              <form action={deleteDelivery} className="mt-2 text-center">
                <input type="hidden" name="id" value={o.id} />
                <Button type="submit" variant="ghost" size="sm" className="gap-1.5 text-destructive">
                  <Trash2 className="size-4" /> {t("delete")}
                </Button>
              </form>
            </div>
          </details>
        ))}
        <details className="rounded-2xl border" open={options.length === 0}>
          <summary className="flex cursor-pointer list-none items-center gap-3 p-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
            <span className="grid size-8 place-items-center rounded-lg bg-[#008848]/10 text-lg text-[#008848]">+</span>
            {t("add")}
          </summary>
          <div className="border-t p-4">{form()}</div>
        </details>
      </div>
    </SettingsPanel>
  );
}
