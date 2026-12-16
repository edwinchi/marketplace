import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getAccountProfile } from "@/lib/account-profile";
import { savePhone } from "../actions";
import { SettingsPanel, FormColumn } from "@/components/settings/settings-panel";
import { SwitchRow } from "@/components/settings/fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { createServiceClient } from "@/lib/supabase/service";
import { isPhoneVerificationConfigured } from "@/lib/sms-verify";
import { PhoneVerify, type PhoneVerifyLabels } from "@/components/settings/phone-verify";

const VERIFY_LABELS = ["verified", "intro", "send", "sending", "sentTo", "codeLabel", "confirm", "checking", "resend", "errLimit", "errFormat", "errSend", "errCode", "errUnavailable"] as const;

export default async function PhonePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { profile: me } = await getCurrentUserAndProfileForRender();
  if (!me) redirect("/login?next=/settings/phone");
  const [{ status }, p, t, tv, { data: phoneRow }] = await Promise.all([
    searchParams,
    getAccountProfile({ id: me.id }),
    getTranslations("Settings.phone"),
    getTranslations("Settings.phoneVerify"),
    createServiceClient().from("profiles").select("phone_verified").eq("id", me.id).maybeSingle(),
  ]);
  const verified = !!phoneRow?.phone_verified;
  // The SMS check shows once a provider is configured (lib/sms-verify.ts) and a number is saved;
  // a number already verified shows its badge either way.
  const showVerify = !!p?.phoneNumber && (verified || isPhoneVerificationConfigured());
  const verifyLabels = Object.fromEntries(VERIFY_LABELS.map((k) => [k, tv(k)])) as PhoneVerifyLabels;

  return (
    <SettingsPanel title={t("title")} status={status}>
      <form action={savePhone}>
        <FormColumn>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="phone_number">{t("label")}</Label>
            <Input id="phone_number" name="phone_number" type="tel" autoComplete="tel" defaultValue={p?.phoneNumber ?? ""} placeholder="+234 800 000 0000" className="h-11" />
            <p className="text-xs text-muted-foreground">{t("hint")}</p>
          </div>
          <SwitchRow name="whatsapp_enabled" defaultChecked={!!p?.whatsappEnabled} label={t("whatsapp")} hint={t("whatsappHint")} />
          <Button type="submit" className="h-11 w-full">{t("save")}</Button>
        </FormColumn>
      </form>
      {showVerify && (
        <div className="mt-6 border-t pt-6">
          <FormColumn>
            <h2 className="text-base font-semibold">{tv("title")}</h2>
            <PhoneVerify verified={verified} labels={verifyLabels} />
          </FormColumn>
        </div>
      )}
    </SettingsPanel>
  );
}
