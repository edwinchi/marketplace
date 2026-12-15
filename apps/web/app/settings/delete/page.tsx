import { getTranslations } from "next-intl/server";
import { SettingsPanel, FormColumn } from "@/components/settings/settings-panel";
import { DataExportCard } from "@/components/data-export-card";
import { DeleteAccountButton } from "@/components/delete-account-button";

export default async function DeleteAccountPage() {
  const t = await getTranslations("Settings.delete");
  return (
    <SettingsPanel title={t("title")}>
      <FormColumn>
        <p className="text-sm/6 text-muted-foreground">{t("intro")}</p>
        <DataExportCard />
        <DeleteAccountButton />
      </FormColumn>
    </SettingsPanel>
  );
}
