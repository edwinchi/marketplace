import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getAccountProfile } from "@/lib/account-profile";
import { saveSwitch } from "../actions";
import { SettingsPanel, FormColumn } from "@/components/settings/settings-panel";
import { SwitchRow } from "@/components/settings/fields";
import { Button } from "@/components/ui/button";

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { profile: me } = await getCurrentUserAndProfileForRender();
  if (!me) redirect("/login?next=/settings/feedback");
  const [{ status }, p, t] = await Promise.all([searchParams, getAccountProfile({ id: me.id }), getTranslations("Settings.feedback")]);

  return (
    <SettingsPanel title={t("title")} status={status}>
      <form action={saveSwitch}>
        <input type="hidden" name="which" value="feedback" />
        <FormColumn>
          <SwitchRow name="value" defaultChecked={!!p?.reviewsDisabled} label={t("label")} hint={t("hint")} />
          <Button type="submit" className="h-11 w-full">{t("save")}</Button>
        </FormColumn>
      </form>
    </SettingsPanel>
  );
}
