import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { getAccountProfile, avatarUrl, initials } from "@/lib/account-profile";
import { ANCHOR_COUNTRIES } from "@/lib/countries";
import { savePersonal } from "./actions";
import { SettingsPanel, FormColumn } from "@/components/settings/settings-panel";
import { AvatarField } from "@/components/settings/avatar-field";
import { SelectField, ChoiceCards } from "@/components/settings/fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default async function PersonalDetailsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { profile: me } = await getCurrentUserAndProfileForRender();
  if (!me) redirect("/login?next=/settings");
  const [{ status }, p, t, locale] = await Promise.all([searchParams, getAccountProfile({ id: me.id }), getTranslations("Settings.personal"), getLocale()]);
  const ts = await getTranslations("Settings.status");
  if (!p) redirect("/login");
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const countries = ANCHOR_COUNTRIES.map((c) => ({ value: c.code, label: names.of(c.code) ?? c.name })).sort((a, b) => a.label.localeCompare(b.label, locale));
  const isBusiness = p.accountType === "business";

  return (
    <SettingsPanel title={t("title")} status={status}>
      <form action={savePersonal} encType="multipart/form-data">
        <FormColumn>
          <AvatarField url={avatarUrl(p.avatarPath)} initials={initials(p.displayName)} labels={{ changePhoto: t("changePhoto"), removePhoto: t("removePhoto"), photoHint: t("photoHint"), photoError: ts("photo") }} />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="display_name">{t("name")} *</Label>
            <Input id="display_name" name="display_name" required maxLength={30} defaultValue={p.displayName} className="h-11" />
            <p className="text-xs text-muted-foreground">{t("nameHint")}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="country_code">{t("country")}</Label>
              <SelectField id="country_code" name="country_code" defaultValue={p.countryCode ?? ""} placeholder={t("countryPlaceholder")} options={countries} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="city">{t("city")}</Label>
              <Input id="city" name="city" maxLength={100} defaultValue={p.city ?? ""} className="h-11" />
            </div>
          </div>
          <p className="-mt-3 text-xs text-muted-foreground">{t("locationHint")}</p>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">{t("sellerType")}</legend>
            <ChoiceCards
              name="account_type"
              defaultValue={isBusiness ? "business" : "private"}
              options={[
                { value: "private", label: t("private"), hint: t("privateHint"), disabled: isBusiness },
                { value: "business", label: t("businessType"), hint: t("businessHint") },
              ]}
            />
            <p className="text-xs text-muted-foreground">{t("sellerTypeNote")}</p>
          </fieldset>

          <Button type="submit" className="h-11 w-full">{t("save")}</Button>
        </FormColumn>
      </form>
    </SettingsPanel>
  );
}
