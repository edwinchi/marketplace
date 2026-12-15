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

export default async function PhonePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { profile: me } = await getCurrentUserAndProfileForRender();
  if (!me) redirect("/login?next=/settings/phone");
  const [{ status }, p, t] = await Promise.all([searchParams, getAccountProfile({ id: me.id }), getTranslations("Settings.phone")]);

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
    </SettingsPanel>
  );
}
