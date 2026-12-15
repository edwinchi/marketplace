import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { changePassword } from "../actions";
import { SettingsPanel, FormColumn } from "@/components/settings/settings-panel";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [{ status }, t] = await Promise.all([searchParams, getTranslations("Settings.password")]);
  const field = (id: string, label: string, autoComplete: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} type="password" required minLength={id === "current_password" ? 1 : 8} autoComplete={autoComplete} className="h-11" />
    </div>
  );

  return (
    <SettingsPanel title={t("title")} status={status}>
      <form action={changePassword}>
        <FormColumn>
          {field("current_password", t("current"), "current-password")}
          {field("new_password", t("new"), "new-password")}
          {field("confirm_password", t("confirm"), "new-password")}
          <p className="text-xs text-muted-foreground">{t("hint")}</p>
          <Button type="submit" className="h-11 w-full">{t("save")}</Button>
          <Link href="/forgot-password" className="text-center text-sm text-brand-green hover:underline">{t("forgot")}</Link>
        </FormColumn>
      </form>
    </SettingsPanel>
  );
}
