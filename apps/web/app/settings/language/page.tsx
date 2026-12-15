import { getLocale, getTranslations } from "next-intl/server";
import { saveLanguage } from "../actions";
import { SettingsPanel, FormColumn } from "@/components/settings/settings-panel";
import { ChoiceCards } from "@/components/settings/fields";
import { Button } from "@/components/ui/button";
import { getDisabledLocales } from "@/lib/language-settings";

const NATIVE: Record<string, string> = { en: "English", nl: "Nederlands", fr: "Français", ar: "العربية", zh: "中文" };

export default async function LanguagePage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ status }, t, locale, disabled] = await Promise.all([searchParams, getTranslations("Settings.language"), getLocale(), getDisabledLocales()]);
  const options = Object.keys(NATIVE)
    .filter((l) => l === "en" || !disabled.has(l) || l === locale)
    .map((l) => ({ value: l, label: NATIVE[l] }));

  return (
    <SettingsPanel title={t("title")} status={status}>
      <form action={saveLanguage}>
        <FormColumn>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
          <ChoiceCards name="locale" defaultValue={locale} options={options} />
          <Button type="submit" className="h-11 w-full">{t("save")}</Button>
        </FormColumn>
      </form>
    </SettingsPanel>
  );
}
