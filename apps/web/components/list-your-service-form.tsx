"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { submitTradeSignup, type SignupState } from "@/app/list-your-service/actions";
import { BUDGETS, OBSTACLES, OUTCOMES, SIGNUP_COUNTRIES, SITUATIONS, campaignOf } from "@/lib/trade-signups";

const CAMPAIGN_KEY = "marketitnow:campaign";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";

const initial: SignupState = { sent: false, error: null };

/** One question with its answers as radio cards; the chosen value is submitted under `name`. */
function Question({ n, name, title, options, label }: { n: number; name: string; title: string; options: readonly string[]; label: (o: string) => string }) {
  const [value, setValue] = useState<string>("");
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 flex items-center gap-2 text-sm font-semibold">
        <span className="flex size-6 items-center justify-center rounded-full bg-brand-green text-xs font-bold text-white">{n}</span>
        {title}
      </legend>
      <RadioGroup name={name} value={value} onValueChange={(v) => setValue(String(v))} className="grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors ${value === o ? "border-brand-green bg-brand-green/5" : "border-input hover:bg-muted"}`}>
            <RadioGroupItem value={o} className="mt-0.5" />
            <span>{label(o)}</span>
          </label>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

export function ListYourServiceForm() {
  const t = useTranslations("ListYourService");
  const [state, formAction, pending] = useActionState(submitTradeSignup, initial);
  const [country, setCountry] = useState<string>("");
  // The ad campaign this visit came from (utm_campaign), kept for the visit so the sign-up says which ad brought it.
  // Written straight into the hidden field: nothing on screen depends on it.
  const campaignRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const fromUrl = campaignOf(new URLSearchParams(window.location.search).get("utm_campaign"));
    let value = fromUrl ?? "";
    try {
      if (fromUrl) sessionStorage.setItem(CAMPAIGN_KEY, fromUrl);
      else value = campaignOf(sessionStorage.getItem(CAMPAIGN_KEY)) ?? "";
    } catch {
      /* storage blocked: keep the URL value */
    }
    if (campaignRef.current) campaignRef.current.value = value;
  }, []);

  if (state.sent) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <CheckCircle2 className="size-10 text-brand-green" aria-hidden />
          <h2 className="text-xl font-bold">{t("thanksTitle")}</h2>
          <p className="max-w-md text-sm text-muted-foreground">{t("thanksBody")}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="py-6">
        <form action={formAction} className="flex flex-col gap-8">
          <Question n={1} name="situation" title={t("q1")} options={SITUATIONS} label={(o) => t(`situation_${o}`)} />
          <Question n={2} name="outcome" title={t("q2")} options={OUTCOMES} label={(o) => t(`outcome_${o}`)} />
          <Question n={3} name="obstacle" title={t("q3")} options={OBSTACLES} label={(o) => t(`obstacle_${o}`)} />
          <Question n={4} name="budget" title={t("q4")} options={BUDGETS} label={(o) => t(`budget_${o}`)} />

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-1 flex items-center gap-2 text-sm font-semibold">
              <span className="flex size-6 items-center justify-center rounded-full bg-brand-green text-xs font-bold text-white">5</span>
              {t("q5")}
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5"><Label htmlFor="business">{t("business")}</Label><Input id="business" name="business" required maxLength={200} autoComplete="organization" /></div>
              <div className="flex flex-col gap-1.5"><Label htmlFor="trade">{t("trade")}</Label><Input id="trade" name="trade" required maxLength={80} placeholder={t("tradePlaceholder")} /></div>
              <div className="flex flex-col gap-1.5"><Label htmlFor="city">{t("city")}</Label><Input id="city" name="city" required maxLength={120} autoComplete="address-level2" /></div>
              <div className="flex flex-col gap-1.5"><Label htmlFor="phone">{t("phone")}</Label><Input id="phone" name="phone" type="tel" required maxLength={40} autoComplete="tel" inputMode="tel" /></div>
              <div className="flex flex-col gap-1.5 sm:col-span-2"><Label htmlFor="email">{t("email")}</Label><Input id="email" name="email" type="email" required maxLength={254} autoComplete="email" /></div>
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t("country")}</span>
              <RadioGroup name="country" value={country} onValueChange={(v) => setCountry(String(v))} className="flex flex-wrap gap-2">
                {[...SIGNUP_COUNTRIES, "other"].map((c) => (
                  <label key={c} className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${country === c ? "border-brand-green bg-brand-green/5" : "border-input hover:bg-muted"}`}>
                    <RadioGroupItem value={c} />{t(`country_${c}`)}
                  </label>
                ))}
              </RadioGroup>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="notes">{t("notes")}</Label>
              <Textarea id="notes" name="notes" rows={3} maxLength={1000} placeholder={t("notesPlaceholder")} />
            </div>
          </fieldset>

          <div className="flex flex-col gap-3 rounded-lg bg-muted/60 p-4 text-sm">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" name="partner" className="mt-0.5 size-4 accent-[#008848]" />
              <span>{t("partner")}</span>
            </label>
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" name="consent" required className="mt-0.5 size-4 accent-[#008848]" />
              <span>{t("consent")}</span>
            </label>
          </div>

          <input ref={campaignRef} type="hidden" name="campaign" defaultValue="" />
          {/* Bots fill in fields people never see. */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
          {state.error && <p role="alert" className="text-sm text-destructive">{t(`error_${state.error}`)}</p>}
          <Button type="submit" size="lg" disabled={pending} className="bg-brand-green text-white hover:bg-brand-green/90">
            {pending ? t("sending") : t("submit")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("privacy")}</p>
        </form>
      </CardContent>
    </Card>
  );
}
