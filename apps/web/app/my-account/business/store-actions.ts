"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { MAX_STORE_PHOTOS, MAX_STORES, WEEKDAYS, isTime, type OpeningHours } from "@/lib/business-stores";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

function text(formData: FormData, name: string, max: number): string {
  return String(formData.get(name) ?? "").trim().slice(0, max);
}

// Create or update one store (id in the form for an update). Business accounts only; the
// table's own RLS enforces the same (20260101010600).
export async function saveStore(formData: FormData) {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) redirect("/login");
  if (profile.account_type !== "business") redirect(`/my-account/business?store=not-business#store-address`);

  const supabase = await createClient();
  const id = text(formData, "id", 40) || null;
  const city = text(formData, "city", 100);
  const address = text(formData, "address", 300);
  if (!city || !address) redirect(`/my-account/business?store=missing#store-address`);

  const opening_hours: OpeningHours = {};
  for (const day of WEEKDAYS) {
    const open = String(formData.get(`${day}_open`) ?? "");
    const close = String(formData.get(`${day}_close`) ?? "");
    opening_hours[day] = formData.get(`${day}_closed`) !== "on" && isTime(open) && isTime(close) && open < close ? { open, close } : null;
  }

  let storeId = id;
  let currentKeys: string[] = [];
  if (storeId) {
    const { data: existing } = await supabase.from("business_stores").select("id, photo_keys").eq("id", storeId).eq("profile_id", profile.id).maybeSingle();
    if (!existing) redirect(`/my-account/business?store=failed#store-address`);
    currentKeys = existing.photo_keys ?? [];
  } else {
    const { count } = await supabase.from("business_stores").select("id", { count: "exact", head: true }).eq("profile_id", profile.id);
    if ((count ?? 0) >= MAX_STORES) redirect(`/my-account/business?store=limit#store-address`);
    storeId = crypto.randomUUID();
  }

  // Photos: keep the ones still ticked, add new uploads up to the limit, delete the rest.
  const keep = formData.getAll("keep_photo").map(String).filter((k) => currentKeys.includes(k));
  const removed = currentKeys.filter((k) => !keep.includes(k));
  const uploads = formData
    .getAll("photos")
    .filter((f): f is File => f instanceof File && f.size > 0 && f.size <= MAX_PHOTO_BYTES && f.type.startsWith("image/"))
    .slice(0, Math.max(0, MAX_STORE_PHOTOS - keep.length));
  const added: string[] = [];
  for (const [i, file] of uploads.entries()) {
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const key = `${user.id}/stores/${storeId}/${Date.now()}-${i}.${ext}`;
    const { error } = await supabase.storage.from("listings").upload(key, file, { contentType: file.type, upsert: false });
    if (!error) added.push(key);
  }
  if (removed.length) await supabase.storage.from("listings").remove(removed);

  const row = {
    region: text(formData, "region", 100) || null,
    city,
    address,
    directions: text(formData, "directions", 500) || null,
    opening_hours,
    timezone: text(formData, "timezone", 60) || "UTC",
    photo_keys: [...keep, ...added],
    updated_at: new Date().toISOString(),
  };
  const { error } = id
    ? await supabase.from("business_stores").update(row).eq("id", storeId).eq("profile_id", profile.id)
    : await supabase.from("business_stores").insert({ ...row, id: storeId, profile_id: profile.id });
  revalidatePath("/my-account/business");
  redirect(`/my-account/business?store=${error ? "failed" : "saved"}#store-address`);
}

export async function deleteStore(formData: FormData) {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  const { data: store } = await supabase.from("business_stores").select("photo_keys").eq("id", id).eq("profile_id", profile.id).maybeSingle();
  if (store) {
    if (store.photo_keys?.length) await supabase.storage.from("listings").remove(store.photo_keys);
    await supabase.from("business_stores").delete().eq("id", id).eq("profile_id", profile.id);
  }
  revalidatePath("/my-account/business");
  redirect(`/my-account/business?store=deleted#store-address`);
}
