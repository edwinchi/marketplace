"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { ANCHOR_COUNTRIES, getCurrencyForCountry } from "@/lib/countries";
import { LOCALE_COOKIE, SUPPORTED_LOCALES, type Locale } from "@/i18n/request";
import { checkRateLimit } from "@/lib/rate-limit";
import { checkImage } from "@/lib/upload-safety";

const MAX_DELIVERY_OPTIONS = 20;

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function text(formData: FormData, name: string, max: number): string {
  return String(formData.get(name) ?? "").trim().slice(0, max);
}

function done(path: string, status: string): never {
  revalidatePath(path);
  revalidatePath("/my-account", "layout");
  redirect(`${path}?status=${status}`);
}

async function requireProfile() {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) redirect("/login?next=/settings");
  return { user, profile, supabase: await createClient() };
}

// Personal details: photo, name, location, seller type.
export async function savePersonal(formData: FormData) {
  const { user, profile, supabase } = await requireProfile();
  const displayName = text(formData, "display_name", 30);
  if (!displayName) done("/settings", "missing");

  const country = text(formData, "country_code", 2).toUpperCase();
  const countryCode = ANCHOR_COUNTRIES.some((c) => c.code === country) ? country : null;
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: displayName, country_code: countryCode, preferred_city: text(formData, "city", 100) || null })
    .eq("id", profile.id);
  if (error) done("/settings", "failed");

  // One-way, as before: private -> business only.
  if (formData.get("account_type") === "business" && profile.account_type !== "business") {
    await supabase.from("profiles").update({ account_type: "business" }).eq("id", profile.id);
  }

  // Photo: replace or remove. Stored in the public listings bucket under the user's own folder,
  // so the existing storage policies cover it.
  const { data: current } = await supabase.from("profiles").select("avatar_path").eq("id", profile.id).maybeSingle();
  const file = formData.get("avatar");
  const removeAvatar = formData.get("remove_avatar") === "on";
  let avatarPath: string | null | undefined;
  if (file instanceof File && file.size > 0) {
    const checked = await checkImage(file, MAX_AVATAR_BYTES);
    if (!checked) done("/settings", "photo");
    if (!(await checkRateLimit(`avatar-upload:${profile.id}`, 10, 3600))) done("/settings", "failed");
    const key = `${user.id}/avatar/${Date.now()}.${checked.ext}`;
    const { error: upErr } = await supabase.storage.from("listings").upload(key, file, { contentType: checked.type, upsert: false });
    if (upErr) done("/settings", "photo");
    avatarPath = key;
  } else if (removeAvatar) {
    avatarPath = null;
  }
  if (avatarPath !== undefined) {
    const { error: avErr } = await supabase.from("profiles").update({ avatar_path: avatarPath }).eq("id", profile.id);
    if (avErr) done("/settings", "photo");
    if (current?.avatar_path && current.avatar_path !== avatarPath) await supabase.storage.from("listings").remove([current.avatar_path]);
  }
  done("/settings", "saved");
}

export async function savePhone(formData: FormData) {
  const { profile, supabase } = await requireProfile();
  const phone = text(formData, "phone_number", 30).replace(/[^\d+\s()-]/g, "") || null;
  if (phone && phone.replace(/\D/g, "").length < 7) done("/settings/phone", "invalid");
  const { error } = await supabase
    .from("profiles")
    .update({ phone_number: phone, whatsapp_enabled: formData.get("whatsapp_enabled") === "on" && !!phone })
    .eq("id", profile.id);
  done("/settings/phone", error ? "failed" : "saved");
}

export async function saveCompany(formData: FormData) {
  const { profile, supabase } = await requireProfile();
  const raw = text(formData, "website_url", 200);
  const websiteUrl = raw ? (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) : null;
  if (websiteUrl) {
    try {
      new URL(websiteUrl);
    } catch {
      done("/settings/business", "invalid");
    }
  }
  const { error } = await supabase
    .from("profiles")
    .update({ business_name: text(formData, "business_name", 80) || null, business_about: text(formData, "business_about", 1000) || null })
    .eq("id", profile.id);
  const { error: webErr } = await supabase.from("profiles").update({ website_url: websiteUrl }).eq("id", profile.id);
  done("/settings/business", error || webErr ? "failed" : "saved");
}

export async function saveLanguage(formData: FormData) {
  const { profile, supabase } = await requireProfile();
  const locale = text(formData, "locale", 5);
  if (!SUPPORTED_LOCALES.includes(locale as Locale)) done("/settings/language", "invalid");
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  await supabase.from("profiles").update({ preferred_language: locale }).eq("id", profile.id);
  done("/settings/language", "saved");
}

// "Disable chats" / "Disable feedback": the form sends the switch state; the database enforces it.
export async function saveSwitch(formData: FormData) {
  const { profile, supabase } = await requireProfile();
  const which = formData.get("which");
  const on = formData.get("value") === "on";
  const path = which === "chats" ? "/settings/chats" : "/settings/feedback";
  const update = which === "chats" ? { chats_disabled: on } : { reviews_disabled: on };
  const { error } = await supabase.from("profiles").update(update).eq("id", profile.id);
  done(path, error ? "failed" : "saved");
}

// Change password: the current password is checked first, so an unattended signed-in browser
// can't be used to take over the account.
export async function changePassword(formData: FormData) {
  const { user, supabase } = await requireProfile();
  const current = String(formData.get("current_password") ?? "");
  const next = String(formData.get("new_password") ?? "");
  const confirm = String(formData.get("confirm_password") ?? "");
  if (next.length < 8) done("/settings/password", "short");
  if (next !== confirm) done("/settings/password", "mismatch");
  if (!user.email) done("/settings/password", "failed");
  // Stops anyone at an unattended, signed-in browser from guessing the current password.
  if (!(await checkRateLimit(`change-password:${user.id}`, 5, 900))) done("/settings/password", "failed");
  const { error: signInErr } = await supabase.auth.signInWithPassword({ email: user.email!, password: current });
  if (signInErr) done("/settings/password", "wrong");
  const { error } = await supabase.auth.updateUser({ password: next });
  done("/settings/password", error ? "failed" : "saved");
}

// Delivery options -----------------------------------------------------------------------------
export async function saveDelivery(formData: FormData) {
  const { profile, supabase } = await requireProfile();
  const id = text(formData, "id", 40) || null;
  const name = text(formData, "name", 80);
  const region = text(formData, "region", 120);
  if (!name || !region) done("/settings/business/delivery", "missing");

  const days = (k: string) => {
    const n = Number(formData.get(k));
    return formData.get(k) !== "" && Number.isInteger(n) && n >= 0 && n <= 90 ? n : null;
  };
  let daysFrom = days("days_from");
  let daysTo = days("days_to");
  if (daysFrom != null && daysTo != null && daysTo < daysFrom) [daysFrom, daysTo] = [daysTo, daysFrom];

  const feeType = ["free", "fixed", "varies"].includes(String(formData.get("fee_type"))) ? String(formData.get("fee_type")) : "free";
  const fee = Number(String(formData.get("fee") ?? "").replace(",", "."));
  const feeMinor = feeType === "fixed" && Number.isFinite(fee) && fee >= 0 ? Math.round(fee * 100) : null;
  if (feeType === "fixed" && feeMinor == null) done("/settings/business/delivery", "fee");

  if (!id) {
    const { count } = await supabase.from("delivery_options").select("id", { count: "exact", head: true }).eq("profile_id", profile.id);
    if ((count ?? 0) >= MAX_DELIVERY_OPTIONS) done("/settings/business/delivery", "delivery-limit");
  }
  const { data: countryRow } = await supabase.from("profiles").select("country_code").eq("id", profile.id).maybeSingle();
  const row = {
    name,
    region,
    days_from: daysFrom,
    days_to: daysTo,
    fee_type: feeType,
    fee_minor: feeMinor,
    currency_code: feeMinor != null ? getCurrencyForCountry(countryRow?.country_code ?? "NG") : null,
    updated_at: new Date().toISOString(),
  };
  const { error } = id
    ? await supabase.from("delivery_options").update(row).eq("id", id).eq("profile_id", profile.id)
    : await supabase.from("delivery_options").insert({ ...row, profile_id: profile.id });
  done("/settings/business/delivery", error ? "failed" : "saved");
}

export async function deleteDelivery(formData: FormData) {
  const { profile, supabase } = await requireProfile();
  await supabase.from("delivery_options").delete().eq("id", text(formData, "id", 40)).eq("profile_id", profile.id);
  done("/settings/business/delivery", "deleted");
}
