"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";

// Profile editing moved to Settings (app/settings/actions.ts). Only account deletion lives here.

export async function deleteAccount() {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) redirect("/login");

  // Soft delete: other tables (listings, messages, offers, orders, ...) reference profiles.id with
  // no cascade, so a hard delete would fail or orphan real transaction history. What /data-deletion
  // promises is done here: the login is removed, personal details are cleared, the person's own
  // extras (photo, company details, stores and their files, delivery options, saved addresses and
  // searches, follows) are deleted, and their live ads come down. Service role: most of these
  // columns aren't in the user-updatable grant, and the auth user is deleted at the end.
  const service = createServiceClient();

  const [{ data: extras }, { data: stores }] = await Promise.all([
    service.from("profiles").select("avatar_path").eq("id", profile.id).maybeSingle(),
    service.from("business_stores").select("photo_keys, registration_doc_path").eq("profile_id", profile.id),
  ]);
  const publicFiles = [extras?.avatar_path, ...(stores ?? []).flatMap((s) => s.photo_keys ?? [])].filter((k): k is string => !!k);
  const privateFiles = (stores ?? []).map((s) => s.registration_doc_path).filter((k): k is string => !!k);
  if (publicFiles.length) await service.storage.from("listings").remove(publicFiles);
  // Documents are uploaded before the store is saved, so also clear any left in the upload folder.
  const { data: loose } = await service.storage.from("business-docs").list(`${user.id}/stores/docs`, { limit: 1000 });
  privateFiles.push(...(loose ?? []).map((f) => `${user.id}/stores/docs/${f.name}`));
  if (privateFiles.length) await service.storage.from("business-docs").remove([...new Set(privateFiles)]);

  await Promise.all([
    service.from("business_stores").delete().eq("profile_id", profile.id),
    service.from("delivery_options").delete().eq("profile_id", profile.id),
    service.from("addresses").delete().eq("profile_id", profile.id),
    service.from("saved_searches").delete().eq("profile_id", profile.id),
    service.from("favorite_sellers").delete().eq("profile_id", profile.id),
    service.from("favorite_sellers").delete().eq("seller_profile_id", profile.id),
    service.from("favorites").delete().eq("profile_id", profile.id),
    service.from("recently_viewed_listings").delete().eq("profile_id", profile.id),
    // Ads stop showing; sold/expired history stays for the other side of past deals.
    service
      .from("listings")
      .update({ status: "deleted", deleted_at: new Date().toISOString() })
      .eq("seller_id", profile.id)
      .in("status", ["active", "draft", "flagged", "pending_payment"]),
  ]);

  await service
    .from("profiles")
    .update({
      status: "deleted",
      display_name: null,
      phone_number: null,
      postal_code: null,
      website_url: null,
      preferred_city: null,
      whatsapp_enabled: false,
      marketing_emails_opt_in: false,
      marketing_listing_tips_opt_in: false,
      marketing_news_opt_in: false,
      marketing_partner_ads_opt_in: false,
      marketing_promotions_opt_in: false,
      marketing_surveys_opt_in: false,
      location_sharing_opt_in: false,
      digital_invoice_opt_in: false,
    })
    .eq("id", profile.id);
  // Columns from 20260101010700, separately so the rest still clears if that update fails.
  await service
    .from("profiles")
    .update({ avatar_path: null, business_name: null, business_about: null, chats_disabled: true, reviews_disabled: true })
    .eq("id", profile.id);

  await service.auth.admin.deleteUser(user.id);

  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
