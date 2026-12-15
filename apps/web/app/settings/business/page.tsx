import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getAccountProfile } from "@/lib/account-profile";
import { getSiteOrigin } from "@/lib/site-url";
import { saveCompany } from "../actions";
import { SettingsPanel, FormColumn } from "@/components/settings/settings-panel";
import { CopyLinkButton } from "@/components/settings/copy-link-button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { profile: me } = await getCurrentUserAndProfileForRender();
  if (!me) redirect("/login?next=/settings/business");
  const [{ status }, p, t, origin] = await Promise.all([searchParams, getAccountProfile({ id: me.id }), getTranslations("Settings.company"), getSiteOrigin()]);
  if (!p) redirect("/login");
  const tc = await getTranslations("Settings");
  const shopUrl = `${origin}/shop/${p.username}`;

  return (
    <SettingsPanel title={t("title")} status={status}>
      <form action={saveCompany}>
        <FormColumn>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="business_name">{t("name")}</Label>
            <Input id="business_name" name="business_name" maxLength={80} defaultValue={p.businessName ?? ""} className="h-11" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="business_about">{t("about")}</Label>
            <Textarea id="business_about" name="business_about" maxLength={1000} rows={5} defaultValue={p.businessAbout ?? ""} placeholder={t("aboutPlaceholder")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="website_url">{t("website")}</Label>
            <Input id="website_url" name="website_url" inputMode="url" defaultValue={p.websiteUrl ?? ""} placeholder="yourbusiness.com" className="h-11" />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t("shopLink")}</span>
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-1.5 ps-3">
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground" dir="ltr">{shopUrl}</span>
              <CopyLinkButton url={shopUrl} labels={{ copy: tc("copy"), copied: tc("copied"), copyFallback: tc("copyFallback") }} />
            </div>
            <p className="text-xs text-muted-foreground">{t("shopLinkHint")}</p>
          </div>
          <Button type="submit" className="h-11 w-full">{t("save")}</Button>
        </FormColumn>
      </form>
    </SettingsPanel>
  );
}
