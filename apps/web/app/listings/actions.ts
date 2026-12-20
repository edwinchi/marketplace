"use server";

import { getExchangeRates } from "@/lib/exchange-rates";
import { paystackSecret, startPaystackPayment } from "@/lib/paystack";
import { deliveryApplies, getCategoryPath } from "@/lib/categories";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { randomUUID } from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { toMinorUnits, SUPPORTED_CURRENCIES } from "@/lib/money";
import { getCurrencyForCountry, ANCHOR_COUNTRIES } from "@/lib/countries";
import type { Database } from "@/lib/supabase/database.types";
import { slugPath } from "@/lib/slug";
import { getTextEmbedding } from "@/lib/embeddings";
import { isSellerProSubscriber } from "@/lib/seller-pro";
import { getNewListingNotificationsGlobalUnlockSetting } from "@/lib/app-settings";
import { pingIndexNow } from "@/lib/indexnow";
import { translateListingForAllVisitors } from "@/lib/listing-auto-translate";
import { checkListingContentPolicy } from "@/lib/content-moderation";
import { verifyAiAnalysis } from "@/lib/ai-analysis-token";
import { getNumericSetting } from "@/lib/numeric-settings";
import { getStripe, EUR_CHECKOUT_PAYMENT_METHOD_TYPES } from "@/lib/stripe";
import { getSiteOrigin } from "@/lib/site-url";
import { tierFromBoostRank } from "@/lib/listing-tiers";
import { parsePriceType, priceMinorFor } from "@/lib/price-types";
import { geocodeLocation } from "@/lib/geocode";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { checkImage } from "@/lib/upload-safety";
import { recordPostAdStep } from "@/lib/post-ad-funnel";
import { runListingChecks, saveFingerprints } from "@/lib/listing-checks";
import { grantReferralRewardFor } from "@/lib/referral-reward";

type AttributeValueInsert = Database["public"]["Tables"]["listing_attribute_values"]["Insert"];
type AttributeMultiOptionInsert = Database["public"]["Tables"]["listing_attribute_multi_options"]["Insert"];

export type ListingFormState = { error: string | null };

// Fire-and-forget, scheduled via next/server's after() rather than a bare unawaited promise --
// this runs inside a Server Action that ends in redirect(), and a serverless function isn't
// guaranteed to keep running background work once its response has gone out. Never blocks listing
// create/update on embedding latency or failure (see lib/embeddings.ts's own best-effort design);
// worst case a listing's title_embedding stays null and it just doesn't participate in semantic
// search (see supabase/migrations/20260101005700_semantic_search.sql), same as any older listing.
//
// Service-role client: title_embedding isn't in the user UPDATE grant (20260101008400), so the
// seller's request-scoped client silently failed this write for every listing created or edited
// after that migration.
function enqueueEmbedding(listingId: string, title: string, description: string) {
  after(async () => {
    const embedding = await getTextEmbedding(`${title}\n${description}`);
    if (!embedding) return;
    const { error } = await createServiceClient().from("listings").update({ title_embedding: embedding as unknown as string }).eq("id", listingId);
    if (error) console.error(`Failed to store title_embedding for listing ${listingId}:`, error);
  });
}

// Coordinates for distance search (lib/geocode.ts) -- after(), like the jobs around it, because a
// geocoder round trip can take a few seconds and posting shouldn't wait on it. Service-role write:
// there's no user UPDATE policy on locations. A failed lookup just leaves the location without
// coordinates (out of distance-filtered results) until the admin backfill retries it.
function enqueueGeocode(locationId: string, city: string, postalCode: string | null, countryCode: string) {
  after(async () => {
    const point = await geocodeLocation({ city, postalCode, countryCode });
    if (!point) return;
    const { error } = await createServiceClient()
      .from("locations")
      .update({ latitude: point.lat, longitude: point.lng })
      .eq("id", locationId);
    if (error) console.error(`Failed to store coordinates for location ${locationId}:`, error);
  });
}

// Same after()-scheduled, best-effort pattern -- a content-policy pre-screen (lib/content-moderation.ts)
// runs on every new or edited listing, not just ones that used AI photo analysis. The status it
// writes says what actually happened: 'clear' = screened and passed, 'flagged' = screened and sent
// to /admin/moderation, 'pending' = the AI call failed, so it was never screened. (This used to
// leave passing listings at 'pending' too, which made "passed" and "never ran" indistinguishable --
// the October 2026 board review read all 28 listings as unreviewed for exactly that reason.)
// Never touches `status`/visibility -- flagged listings stay live for a human to actually decide,
// not auto-removed on an unproven model's say-so. An edit re-screens, since the text changed.
//
// Service-role client, not the seller's own request-scoped one: moderation_status is column-level
// locked to service_role only (supabase/migrations/20260101007800_listing_moderation_lockdown.sql)
// specifically so a flagged seller can't just PATCH their own listing back to 'clear' themselves --
// the same self-service-bypass concern as listings.published_at and the ad-bump feature.
function enqueueModerationCheck(listingId: string, title: string, description: string) {
  after(async () => {
    const { checked, flagged, reason } = await checkListingContentPolicy(title, description);
    if (!checked) console.error(`Moderation pre-screen could not run for listing ${listingId}; left pending`);
    const supabase = createServiceClient();
    // The checks before going live (lib/listing-checks.ts) may already have flagged this ad: a
    // passing AI pre-screen must not clear that, and its reason is merged into metadata, not
    // written over it.
    const { data: current } = await supabase.from("listings").select("check_reasons, metadata").eq("id", listingId).maybeSingle();
    const otherFlags = (current?.check_reasons ?? []).some((r) => r !== "price_below");
    const metadata = { ...((current?.metadata as Record<string, unknown> | null) ?? {}), ...(flagged ? { moderation_reason: reason } : {}) };
    const { error } = await supabase
      .from("listings")
      .update(
        flagged
          ? { moderation_status: "flagged", metadata }
          : { moderation_status: otherFlags ? "flagged" : checked ? "clear" : "pending" },
      )
      .eq("id", listingId);
    if (error) console.error(`Failed to record moderation result for listing ${listingId}:`, error);
  });
}

// Records what the AI photo analysis suggested for this listing (AGENTS.md §5) when the form carries
// its signed token -- the suggestion as the model made it, not what the seller ended up publishing,
// so the two can be compared when tuning. Unsigned, expired or someone else's token = nothing
// recorded (lib/ai-analysis-token.ts). Service role because listing_ai_metadata has no client write
// policy by design, so ownership is checked here explicitly. Upsert: re-running the AI on the edit
// page replaces the earlier suggestion.
function enqueueAiMetadata(listingId: string, profileId: string, token: FormDataEntryValue | null) {
  if (typeof token !== "string" || !token) return;
  after(async () => {
    const analysis = verifyAiAnalysis(token, profileId);
    if (!analysis) {
      console.warn(`Ignored an invalid or expired AI analysis token for listing ${listingId}`);
      return;
    }
    const supabase = createServiceClient();
    const { data: owned, error: ownedError } = await supabase
      .from("listings")
      .select("id")
      .eq("id", listingId)
      .eq("seller_id", profileId)
      .maybeSingle();
    if (ownedError || !owned) {
      if (ownedError) console.error(`Failed to check listing ownership for AI metadata ${listingId}:`, ownedError);
      return;
    }
    const { error } = await supabase.from("listing_ai_metadata").upsert({
      listing_id: listingId,
      raw_vision_analysis: {
        title: analysis.title,
        description: analysis.description,
        category_label: analysis.categoryLabel,
        attributes: analysis.attributes ?? {},
      },
      suggested_category_id: analysis.categoryId || null,
      model_name: analysis.model?.slice(0, 100) ?? null,
      processed_at: new Date(analysis.issuedAt).toISOString(),
    });
    if (error) console.error(`Failed to record AI metadata for listing ${listingId}:`, error);
  });
}

// Same after()-scheduled, best-effort pattern as enqueueEmbedding above. Permanent, unconditional
// behavior (not a Seller Pro perk, and not gated behind any admin toggle) -- every real listing
// gets translated for every supported non-English visitor, by explicit, repeated request: this is
// a site-wide reach/SEO feature (a French- or Dutch-locale visitor can read any real listing, not
// just ones from paying sellers), not a per-seller productivity perk. The manual "Translate" button
// on the edit-listing page (translateListing in translate-action.ts) stays Seller Pro-exclusive --
// this is only about the automatic background pass every create/update already triggers.
function enqueueTranslation(listingId: string, title: string, description: string) {
  after(async () => {
    const { error } = await translateListingForAllVisitors(listingId, title, description);
    if (error) console.error(`Failed to auto-translate listing ${listingId}:`, error);
  });
}

// Same after()-scheduled, best-effort pattern as the two helpers above -- fans a "new listing"
// notification out to every registered user who hasn't opted out (profiles.notify_new_listings,
// default true), in one set-based INSERT ... SELECT (see
// supabase/migrations/20260101006100_new_listing_notifications.sql) rather than fetching every
// eligible profile id into this request and inserting row-by-row. Only wired into createListing,
// not updateListing -- this is about new postings, not edits to existing ones.
//
// The broadcast itself is a Seller Pro perk for the POSTER, not a gate on who can receive it --
// a Seller Pro seller's listing reaches every opted-in registered user in the listing's own
// country; a non-subscriber's listing doesn't get this treatment at all, unless the admin's global
// unlock (app_settings.new_listing_notifications_global_unlock, see lib/app-settings.ts) makes it
// free for every seller. isSellerProSubscriber() here reflects the CURRENT caller, i.e. the seller
// who just posted, since this only ever runs from within their own createListing call.
//
// countryCode scopes recipients to profiles.country_code (see
// supabase/migrations/20260101006200_profile_country_and_notification_scoping.sql) -- an explicit,
// user-set field, not inferred -- to cut exposure to people not really in that market and the size
// of each broadcast. A recipient with no country set never matches and won't be notified; only a
// null countryCode here (which shouldn't happen in practice, every listing requires a country at
// creation) would skip the filter and notify everyone regardless of country.
function enqueueNewListingNotifications(listingId: string, sellerId: string, title: string, countryCode: string | null) {
  after(async () => {
    const [sellerIsPro, globalUnlock] = await Promise.all([isSellerProSubscriber(), getNewListingNotificationsGlobalUnlockSetting()]);
    if (!sellerIsPro && !globalUnlock) return;

    const { error } = await createServiceClient().rpc("notify_new_listing", { p_listing_id: listingId, p_seller_id: sellerId, p_title: title, p_country_code: countryCode });
    if (error) console.error(`Failed to fan out new-listing notifications for listing ${listingId}:`, error);
  });
}

// Dynamic attribute inputs are named attr__<attributeId>__<stableKey>__<dataType> — the form
// already knows this from attributesByCategory (lib/categories.ts), so encoding it here avoids a
// second server-side lookup. It's not a trust boundary: worst case a mismatched dataType just
// lands the value in the wrong (still-typed) column or fails the table's CHECK constraint.
const ATTR_FIELD_RE = /^attr__([^_]+(?:-[^_]+)*)__(.+)__(.+)$/;

async function saveAttributeValues(
  supabase: Awaited<ReturnType<typeof createClient>>,
  listingId: string,
  formData: FormData,
) {
  let conditionStableKey: string | null = null;

  // Grouped by attribute id first, not inserted per form-data entry directly: a multi_select
  // renders as several checkboxes sharing one field name (components/listing-attribute-field.tsx),
  // so formData has one entry per checked option, all needing to land in the SAME
  // listing_attribute_multi_options rows for one attribute, not one listing_attribute_values row
  // each (that would violate its (listing_id, attribute_id) primary key on the second checked box).
  const byAttribute = new Map<string, { stableKey: string; dataType: string; values: string[] }>();
  for (const [key, rawValue] of formData.entries()) {
    const match = key.match(ATTR_FIELD_RE);
    if (!match) continue;
    const [, attributeId, stableKey, dataType] = match;
    const value = String(rawValue).trim();
    if (!value) continue;
    const entry = byAttribute.get(attributeId) ?? { stableKey, dataType, values: [] };
    entry.values.push(value);
    byAttribute.set(attributeId, entry);
  }

  const multiOptionRows: AttributeMultiOptionInsert[] = [];
  for (const [attributeId, { stableKey, dataType, values }] of byAttribute) {
    if (dataType === "multi_select") {
      for (const optionId of values) multiOptionRows.push({ listing_id: listingId, attribute_id: attributeId, option_id: optionId });
      continue;
    }

    const value = values[0];
    const row: AttributeValueInsert = { listing_id: listingId, attribute_id: attributeId };
    if (dataType === "single_select") row.value_option_id = value;
    else if (dataType === "integer" || dataType === "decimal") row.value_number = Number(value);
    else if (dataType === "date") row.value_date = value;
    else if (dataType === "boolean") row.value_boolean = value === "true";
    else row.value_text = value;

    const { error } = await supabase.from("listing_attribute_values").insert(row);
    if (error) throw new Error(error.message);

    if (stableKey === "condition" && dataType === "single_select") {
      const { data: option } = await supabase
        .from("attribute_options")
        .select("stable_key")
        .eq("id", value)
        .single();
      conditionStableKey = option?.stable_key ?? null;
    }
  }

  if (multiOptionRows.length > 0) {
    const { error } = await supabase.from("listing_attribute_multi_options").insert(multiOptionRows);
    if (error) throw new Error(error.message);
  }

  if (conditionStableKey) {
    await supabase.from("listings").update({ condition_code: conditionStableKey }).eq("id", listingId);
  }
}

// Only real images (type, size and the file's own bytes; lib/upload-safety.ts) -- anything else is
// skipped, never stored. Order is kept.
async function checkedImages(values: FormDataEntryValue[]) {
  const files = values.filter((f): f is File => f instanceof File && f.size > 0);
  const checked = await Promise.all(files.map(async (file) => ({ file, check: await checkImage(file) })));
  return checked.flatMap(({ file, check }) => (check ? [{ file, ...check }] : []));
}

async function uploadPhotos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  authUserId: string,
  listingId: string,
  formData: FormData,
): Promise<{ path: string; file: File }[]> {
  // Images only (lib/upload-safety.ts): anything else is skipped, never stored.
  const files = await checkedImages(formData.getAll("photos"));
  const uploaded: { path: string; file: File }[] = [];
  for (let i = 0; i < files.length; i++) {
    const { file, ext, type } = files[i];
    // First path segment must be the uploader's auth.uid() — storage RLS (20260101001900
    // migration) checks exactly this, matching client-writable paths to their owner.
    const path = `${authUserId}/${listingId}/${i}.${ext}`;
    const { error: uploadError } = await supabase.storage.from("listings").upload(path, file, { upsert: true, contentType: type });
    if (uploadError) throw new Error(uploadError.message);
    const { error: mediaError } = await supabase.from("listing_media").insert({ listing_id: listingId, storage_key: path, media_type: "image", sort_order: i });
    if (mediaError) throw new Error(mediaError.message);
    uploaded.push({ path, file });
  }
  return uploaded;
}

// Reconciles listing_media with the edit form's photo manager (components/listings/edit-photo-
// manager.tsx) against a `photo_order` list of `existing:<mediaId>` / `new` tokens in final order,
// rather than diffing before/after: existing photos not named in it are removed (row + storage
// object — best-effort on the storage side, since a stray orphaned object is harmless but blocking
// the whole save on a transient storage hiccup isn't worth it), survivors get a fresh sort_order
// matching their new position, and "new" tokens consume the next file from the `photos` input in
// order and get uploaded fresh. Guarded by photo_manager_present so a form that doesn't render the
// manager at all (there isn't one today, but nothing here should assume it always will) leaves
// photos untouched instead of reading its absence as "remove everything".
async function updatePhotos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  authUserId: string,
  listingId: string,
  formData: FormData,
): Promise<{ path: string; file: File }[]> {
  const uploaded: { path: string; file: File }[] = [];
  if (formData.get("photo_manager_present") !== "1") return uploaded;

  const order = formData.getAll("photo_order").map(String);
  const newFiles = await checkedImages(formData.getAll("photos"));

  const { data: currentRows } = await supabase.from("listing_media").select("id, storage_key").eq("listing_id", listingId);
  const keptIds = new Set(order.filter((t) => t.startsWith("existing:")).map((t) => t.slice("existing:".length)));

  for (const row of (currentRows ?? []).filter((r) => !keptIds.has(r.id))) {
    await supabase.storage.from("listings").remove([row.storage_key]);
    await supabase.from("listing_media").delete().eq("id", row.id);
  }

  let newFileIndex = 0;
  for (let sortOrder = 0; sortOrder < order.length; sortOrder++) {
    const token = order[sortOrder];
    if (token.startsWith("existing:")) {
      await supabase.from("listing_media").update({ sort_order: sortOrder }).eq("id", token.slice("existing:".length));
      continue;
    }
    const next = newFiles[newFileIndex++];
    if (!next) continue;
    const { file, ext, type } = next;
    // A random filename, not the create-flow's index-based one -- an edit can add new photos
    // alongside survivors that already occupy whatever index-based names they were given at
    // creation, so reusing 0.jpg/1.jpg here risks overwriting one of those instead of adding a
    // new object.
    const path = `${authUserId}/${listingId}/${randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage.from("listings").upload(path, file, { upsert: false, contentType: type });
    if (uploadError) throw new Error(uploadError.message);
    await supabase.from("listing_media").insert({ listing_id: listingId, storage_key: path, media_type: "image", sort_order: sortOrder });
    uploaded.push({ path, file });
  }
  return uploaded;
}

// The seller's own website — shown alongside "Message seller" on every one of their listings, not
// stored per-listing. Bare domains ("example.com") are accepted and given a scheme so the eventual
// <a href> is a real, clickable link rather than a relative path on this site.
function normalizeWebsiteUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme).toString();
  } catch {
    return null;
  }
}

// Shared by createListing's tail and updateListing -- starts a Stripe Checkout session for a
// Plus/Premium tier upgrade and redirects there. A no-op (returns, never redirects) for "free" or
// an unrecognized tier value, so callers can invoke this unconditionally with whatever the form
// submitted rather than guarding it themselves.
async function maybeStartTierUpgradeCheckout({
  supabase,
  user,
  profile,
  listingId,
  title,
  listingPath,
  advertiseTier,
}: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { email?: string | null };
  profile: { id: string };
  listingId: string;
  title: string;
  listingPath: string;
  advertiseTier: string;
}): Promise<void> {
  if (advertiseTier !== "plus" && advertiseTier !== "premium") return;
  const priceCents = await getNumericSetting(advertiseTier === "plus" ? "listing_tier_plus_price_cents" : "listing_tier_premium_price_cents");
  const origin = await getSiteOrigin();

  // Paystack when it is set up (lib/paystack.ts: Africa and Europe), else Stripe.
  if (paystackSecret()) {
    const { data: row } = await supabase.from("listings").select("currency_code").eq("id", listingId).single();
    const url = await startPaystackPayment({
      email: user.email,
      profileId: profile.id,
      listingId,
      listingCurrency: row?.currency_code,
      eurCents: priceCents,
      type: "listing_tier_upgrade",
      tier: advertiseTier,
      origin,
      rates: (await getExchangeRates())?.rates ?? null,
    });
    if (url) redirect(url);
    return;
  }

  const stripe = getStripe();
  if (!stripe) return;
  const { data: buyerRow } = await supabase.from("profiles").select("stripe_customer_id").eq("id", profile.id).single();
  let customerId = buyerRow?.stripe_customer_id ?? undefined;
  // A stored id only resolves under the mode (test/live) it was created in -- same guard as every
  // other Stripe customer lookup in this codebase.
  if (customerId) {
    try {
      await stripe.customers.retrieve(customerId);
    } catch {
      customerId = undefined;
    }
  }
  if (!customerId) {
    const customer = await stripe.customers.create({ email: user.email ?? undefined, metadata: { profile_id: profile.id } });
    customerId = customer.id;
    await createServiceClient().from("profiles").update({ stripe_customer_id: customerId }).eq("id", profile.id);
  }
  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: "payment",
    // See lib/stripe.ts's EUR_CHECKOUT_PAYMENT_METHOD_TYPES -- confirmed live this is required for
    // iDEAL to actually show on these small flat fees, not just Stripe's default dynamic mode.
    payment_method_types: EUR_CHECKOUT_PAYMENT_METHOD_TYPES,
    line_items: [
      {
        price_data: {
          // Flat platform fee, not proportional to the listing's own price -- always EUR
          // regardless of the listing's own currency_code (see bump-actions.ts's identical fix).
          currency: "eur",
          unit_amount: priceCents,
          product_data: {
            name: `${advertiseTier === "plus" ? "Plus" : "Premium"} listing: ${title}`,
            images: [`${origin}/logo-sm.png`],
          },
        },
        quantity: 1,
      },
    ],
    // See app/listings/payment-actions.ts's identical line for why -- confirmed live, not a guess.
    ...({ managed_payments: { enabled: false } } as Record<string, unknown>),
    success_url: `${origin}${listingPath}?tier=success`,
    cancel_url: `${origin}${listingPath}?tier=canceled`,
    metadata: { type: "listing_tier_upgrade", listing_id: listingId, tier: advertiseTier },
  });
  if (session.url) redirect(session.url);
}

export async function createListing(_prevState: ListingFormState, formData: FormData): Promise<ListingFormState> {
  // Messages in the seller's site language (the post-ad form is translated; the edit form isn't).
  const t = await getTranslations("PostAdForm");
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) return { error: t("errSignIn") };

  // Per-account, not per-IP -- a genuine seller bulk-posting from their own account is the normal
  // case this shouldn't punish; a scripted spam bot cycling through many accounts is what this
  // (combined with Turnstile below) is actually for. No rate limiting existed on this action at
  // all before this -- signup already had it (app/signup/actions.ts), posting didn't.
  const ip = clientIpFromHeaders(await headers());
  const allowedToPost = await checkRateLimit(`create-listing:${profile.id}`, 10, 3600);
  if (!allowedToPost) return { error: t("errTooFast") };

  const turnstileOk = await verifyTurnstileToken(String(formData.get("cf-turnstile-response") ?? "") || null, ip);
  if (!turnstileOk) return { error: t("errVerification") };

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const categoryId = String(formData.get("category_id") ?? "");
  const price = Number(formData.get("price") ?? 0);
  const city = String(formData.get("city") ?? "").trim();
  const countryCode = String(formData.get("country_code") ?? "");
  // Letters, digits, spaces and hyphens only (NL "1234 AB", FR "75001", UK "SW1A 1AA"); anything
  // else (a dialling code like "+237" was found in production) is dropped rather than stored.
  const postalCodeRaw = String(formData.get("postal_code") ?? "").trim();
  const postalCode = /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(postalCodeRaw) ? postalCodeRaw : "";
  // Ticket ads have no pickup or shipping (lib/categories.ts deliveryApplies), whatever was submitted.
  const delivers = deliveryApplies(await getCategoryPath(String(formData.get("category_id") ?? "")));
  const pickupAvailable = delivers && formData.get("pickup_available") === "on";
  const deliveryAvailable = delivers && formData.get("delivery_available") === "on";
  const offersAllowed = formData.get("offers_allowed") === "on";
  // Only meaningful when shipping is actually offered -- a pickup-only listing has no shipping
  // cost to store, and an empty/zero field means free shipping, not "unset".
  const shippingCostRaw = Number(formData.get("shipping_cost") ?? 0);
  const shippingCostMinor = deliveryAvailable && shippingCostRaw > 0 ? toMinorUnits(shippingCostRaw) : deliveryAvailable ? 0 : null;
  const priceType = parsePriceType(formData.get("price_type"));
  const websiteUrlRaw = String(formData.get("website_url") ?? "");

  if (!title || !description || !categoryId || !city || !countryCode) {
    return { error: t("errRequired") };
  }
  // Only fixed/bidding need an amount -- free/swap/see-description/on-request don't (see
  // lib/price-types.ts), so a missing price is no longer a blanket "required field" error.
  const pricing = priceMinorFor(priceType, price);
  if ("error" in pricing) return { error: t("errPrice") };
  // Validated against the real country list server-side -- a direct call to this action (bypassing
  // the <select> the UI renders) with a bogus code would otherwise silently store a garbage
  // locations.country_code and price in EUR (getCurrencyForCountry's fallback for an unrecognized
  // code), the same class of bug this whole country/currency fix was about. Same check
  // updateCountry() (my-account/preferences/actions.ts) already applies to the profile-level field.
  if (!ANCHOR_COUNTRIES.some((c) => c.code === countryCode)) {
    return { error: t("errCountry") };
  }
  // Currency is an explicit seller choice (a dedicated picker under the price field), not derived
  // from country -- per explicit request, reversing an earlier fix that removed a manual picker
  // over a real country/currency mismatch bug (a Cameroon listing stored as NGN). Still validated
  // against the real currency list server-side (never trust an arbitrary client string into a
  // column exchange-rate conversion later reads), falling back to the country-derived default only
  // if the submitted value is missing or not a real supported code.
  const submittedCurrency = String(formData.get("currency_code") ?? "");
  const currencyCode = (SUPPORTED_CURRENCIES as readonly string[]).includes(submittedCurrency)
    ? (submittedCurrency as (typeof SUPPORTED_CURRENCIES)[number])
    : getCurrencyForCountry(countryCode);
  if (websiteUrlRaw.trim() && !normalizeWebsiteUrl(websiteUrlRaw)) {
    return { error: t("errWebsite") };
  }

  const supabase = await createClient();

  if (websiteUrlRaw.trim()) {
    await supabase.from("profiles").update({ website_url: normalizeWebsiteUrl(websiteUrlRaw) }).eq("id", profile.id);
  }

  const { data: location, error: locationError } = await supabase
    .from("locations")
    .insert({ city, country_code: countryCode, postal_code: postalCode || null })
    .select("id")
    .single();
  if (locationError || !location) {
    console.error("createListing: saving the location failed:", locationError?.message);
    return { error: t("errSave") };
  }

  const { data: listing, error: listingError } = await supabase
    .from("listings")
    .insert({
      seller_id: profile.id,
      category_id: categoryId,
      location_id: location.id,
      source_language: "en",
      title,
      description,
      price_minor: pricing.priceMinor,
      currency_code: currencyCode,
      price_type: priceType,
      pickup_available: pickupAvailable,
      delivery_available: deliveryAvailable,
      shipping_cost_minor: shippingCostMinor,
      offers_allowed: offersAllowed,
      status: "active",
      // Overwritten with the database's now() by the listings_user_write_guard trigger
      // (supabase/migrations/20260101008900) for any user-originated insert, so a direct API call
      // can't backdate or future-date it to game the feed's published_at ordering.
      published_at: new Date().toISOString(),
      // 60 days, matching common classifieds convention — the expiry sweep
      // (supabase/migrations/20260101004200_listing_expiry.sql) flips anything past this to
      // 'expired' so the marketplace feed doesn't fill up with abandoned listings.
      expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString(),
    })
    .select("id")
    .single();
  if (listingError || !listing) {
    console.error("createListing: saving the listing failed:", listingError?.message);
    return { error: t("errSave") };
  }

  try {
    await saveAttributeValues(supabase, listing.id, formData);
    const uploaded = await uploadPhotos(supabase, user.id, listing.id, formData);
    await saveFingerprints(listing.id, uploaded);
  } catch (e) {
    return { error: e instanceof Error ? e.message : t("errSave") };
  }

  // Checks before the ad goes live (lib/listing-checks.ts). Runs before the redirect so a held ad
  // is never public, not even for a moment. A failure here never blocks posting.
  let held = false;
  try {
    held = !!(await runListingChecks({ listingId: listing.id, sellerId: profile.id, aiToken: formData.get("ai_analysis_token") }))?.hold;
  } catch (e) {
    console.error(`Listing checks failed for ${listing.id}:`, e);
  }

  enqueueEmbedding(listing.id, title, description);
  enqueueTranslation(listing.id, title, description);
  enqueueModerationCheck(listing.id, title, description);
  enqueueAiMetadata(listing.id, profile.id, formData.get("ai_analysis_token"));
  enqueueGeocode(location.id, city, postalCode || null, countryCode);
  // A held ad isn't public yet, so nobody is told about it and search engines aren't pinged.
  if (!held) {
    // An invited seller's first live ad earns both of them a free 7-day boost (once).
    after(() => grantReferralRewardFor(profile.id).then(() => undefined));
    enqueueNewListingNotifications(listing.id, profile.id, title, countryCode || null);
    after(() => pingIndexNow([`https://marketitnow.net/listings/${slugPath(title, listing.id)}`]));
  }
  after(() => recordPostAdStep(user, profile.id, "done"));

  revalidatePath("/");
  const listingPath = `/listings/${slugPath(title, listing.id)}`;

  // Plus/Premium (components/listings/advertise-tier-selector.tsx): the listing itself is never
  // blocked on payment -- it's already created and live at the free tier. A paid tier redirects to
  // Stripe instead of the listing page; the webhook (app/api/stripe/webhook/route.ts) applies
  // boost_rank once payment actually succeeds, same "create first, upgrade after" shape as the
  // ad-bump and Business-subscription flows.
  const advertiseTier = String(formData.get("advertise_tier") ?? "free");
  await maybeStartTierUpgradeCheckout({ supabase, user, profile, listingId: listing.id, title, listingPath, advertiseTier });

  redirect(listingPath);
}

export async function updateListing(
  listingId: string,
  _prevState: ListingFormState,
  formData: FormData,
): Promise<ListingFormState> {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) return { error: "You must be signed in." };

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const categoryId = String(formData.get("category_id") ?? "");
  const price = Number(formData.get("price") ?? 0);
  const websiteUrlRaw = String(formData.get("website_url") ?? "");

  if (!title || !description || !categoryId) {
    return { error: "Please fill in every required field." };
  }
  if (websiteUrlRaw.trim() && !normalizeWebsiteUrl(websiteUrlRaw)) {
    return { error: "That website address doesn't look right." };
  }

  const supabase = await createClient();

  // Read before anything is written: the current price type is the fallback when the submitted
  // form doesn't carry one, and currency/boost_rank are needed further down.
  const { data: currentListing } = await supabase.from("listings").select("currency_code, boost_rank, price_type").eq("id", listingId).single();
  const submittedPriceType = formData.get("price_type");
  const priceType = parsePriceType(submittedPriceType ?? currentListing?.price_type);
  const pricing = priceMinorFor(priceType, price);
  if ("error" in pricing) return { error: pricing.error };

  // Seller-wide, not per-listing (same field createListing writes) — an empty submission here
  // intentionally clears it, unlike create, since this is the one place a seller can remove it.
  await supabase.from("profiles").update({ website_url: normalizeWebsiteUrl(websiteUrlRaw) }).eq("id", profile.id);

  // Currency is now an explicit, independently editable seller choice (see createListing) --
  // validated against the real currency list, falling back to the listing's current currency
  // (fetched below) rather than guessing from country if the submitted value is missing/invalid.
  const submittedCurrency = String(formData.get("currency_code") ?? "");
  const currencyCode = (SUPPORTED_CURRENCIES as readonly string[]).includes(submittedCurrency)
    ? (submittedCurrency as (typeof SUPPORTED_CURRENCIES)[number])
    : (currentListing?.currency_code ?? "EUR");

  // RLS's listing_write policy already scopes this update to seller_id = current_profile_id().
  const { error: updateError } = await supabase
    .from("listings")
    .update({ title, description, category_id: categoryId, price_minor: pricing.priceMinor, price_type: priceType, currency_code: currencyCode })
    .eq("id", listingId);
  if (updateError) return { error: updateError.message };

  await supabase.from("listing_attribute_values").delete().eq("listing_id", listingId);
  await supabase.from("listing_attribute_multi_options").delete().eq("listing_id", listingId);
  try {
    await saveAttributeValues(supabase, listingId, formData);
    const uploaded = await updatePhotos(supabase, user.id, listingId, formData);
    await saveFingerprints(listingId, uploaded);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save listing details." };
  }

  // The same checks as a new ad: a changed price, text or photo can hold it too.
  try {
    await runListingChecks({ listingId, sellerId: profile.id, aiToken: formData.get("ai_analysis_token") });
  } catch (e) {
    console.error(`Listing checks failed for ${listingId}:`, e);
  }

  enqueueEmbedding(listingId, title, description);
  enqueueTranslation(listingId, title, description);
  enqueueModerationCheck(listingId, title, description);
  enqueueAiMetadata(listingId, profile.id, formData.get("ai_analysis_token"));
  after(() => pingIndexNow([`https://marketitnow.net/listings/${slugPath(title, listingId)}`]));

  // The real page lives at a slugged path (/listings/[...slug]) this function has no way to
  // reconstruct without a DB round-trip -- revalidating the literal route pattern instead of a
  // guessed resolved URL is the documented way to invalidate every path under a dynamic segment.
  revalidatePath("/listings/[...slug]", "page");
  const listingPath = `/listings/${slugPath(title, listingId)}`;

  // Only starts a checkout when the submitted tier is actually a change from what's already on
  // the listing -- otherwise re-saving an edit on an already-Plus/Premium listing would silently
  // re-charge the seller every time they touch the form. Picking "Free" while already on a paid
  // tier is a deliberate no-op, not a downgrade/cancellation -- there's no refund flow to pair it
  // with, so boost_rank is simply left as-is rather than taking away something already paid for.
  const advertiseTier = String(formData.get("advertise_tier") ?? "free");
  const currentTier = tierFromBoostRank(currentListing?.boost_rank);
  if (advertiseTier !== currentTier) {
    await maybeStartTierUpgradeCheckout({ supabase, user, profile, listingId, title, listingPath, advertiseTier });
  }

  redirect(listingPath);
}

export async function deleteListing(listingId: string) {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");
  const supabase = await createClient();
  const now = new Date().toISOString();
  await supabase.from("listings").update({ status: "deleted", deleted_at: now }).eq("id", listingId).eq("seller_id", profile.id);
  // Removing an ad means the seller isn't selling it any more (see markListingSold for sold ones).
  await createServiceClient()
    .from("listings")
    .update({ closed_reason: "not_selling", closed_at: now })
    .eq("id", listingId)
    .eq("seller_id", profile.id)
    .is("closed_reason", null);
  revalidatePath("/");
  revalidatePath("/my-account/my-listings");
  redirect("/my-account/my-listings");
}

export type SoldWhere = "here" | "elsewhere";

// Marks a deal done without deleting anything — reuses the same "hidden from browse" mechanism as
// delete (the active-feed RLS policy only ever matches status='active'), but keeps the listing
// visible on the seller's own profile/history as a completed sale, unlike a delete.
// The seller says where it sold (closed_reason, 20260101011200): that feeds their public
// "sold on MarketitNow" count. Sellers have no column grant for it, so the service key writes it,
// limited to the seller's own active or expired ad by the filters below.
export async function markListingSold(listingId: string, where: SoldWhere) {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");
  if (where !== "here" && where !== "elsewhere") return;
  await createServiceClient()
    .from("listings")
    .update({ status: "sold", closed_reason: where === "here" ? "sold_here" : "sold_elsewhere", closed_at: new Date().toISOString() })
    .eq("id", listingId)
    .eq("seller_id", profile.id)
    .in("status", ["active", "expired"]);
  revalidatePath("/");
  revalidatePath("/my-account/my-listings");
  // The real page lives at a slugged path (/listings/[...slug]) this function has no way to
  // reconstruct without a DB round-trip -- revalidating the literal route pattern instead of a
  // guessed resolved URL is the documented way to invalidate every path under a dynamic segment.
  revalidatePath("/listings/[...slug]", "page");
}

// "Reserved" (Marktplaats' "Gereserveerd"): hold an item for one buyer without taking the listing
// down. Visible everywhere with a badge; Direct Buy and new offers pause while it's set. The
// seller_id filter is belt-and-braces on top of listing_write RLS.
export async function toggleListingReserved(listingId: string, reserved: boolean) {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");
  const supabase = await createClient();
  await supabase.from("listings").update({ is_reserved: reserved }).eq("id", listingId).eq("seller_id", profile.id);
  revalidatePath("/listings/[...slug]", "page");
  revalidatePath("/my-account/my-listings");
}

// Undoes markListingSold, or brings back a listing the expiry sweep flipped to 'expired' — same
// action either way, since both just need status returned to 'active' to reappear in browse/search.
export async function relistListing(listingId: string) {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");
  const supabase = await createClient();
  await supabase
    .from("listings")
    .update({ status: "active", expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString() })
    .eq("id", listingId)
    .eq("seller_id", profile.id);
  // Back on sale, so it no longer counts as sold anywhere.
  await createServiceClient()
    .from("listings")
    .update({ closed_reason: null, closed_at: null })
    .eq("id", listingId)
    .eq("seller_id", profile.id)
    .eq("status", "active");
  revalidatePath("/");
  // The real page lives at a slugged path (/listings/[...slug]) this function has no way to
  // reconstruct without a DB round-trip -- revalidating the literal route pattern instead of a
  // guessed resolved URL is the documented way to invalidate every path under a dynamic segment.
  revalidatePath("/listings/[...slug]", "page");
}

export type DeleteResult = { error: string | null };

// Real hard delete — removes the row entirely, unlike deleteListing()'s soft delete above.
// listing_media/listing_translations/listing_attribute_values/listing_attribute_multi_options/
// listing_ai_metadata/favorites all cascade on listings.id, so those go with it. offers and
// conversations do NOT cascade (real transaction/message history shouldn't silently vanish), so
// deleting a listing with either fails with a foreign-key violation — caught below and surfaced
// as a clear reason instead of a raw DB error, with the existing soft delete as the fallback.
export async function deleteListingPermanently(listingId: string): Promise<DeleteResult> {
  const { profile } = await getCurrentUserAndProfile();
  if (!profile) redirect("/login");

  const supabase = await createClient();
  const { data: media } = await supabase.from("listing_media").select("storage_key").eq("listing_id", listingId);

  const { error } = await supabase.from("listings").delete().eq("id", listingId).eq("seller_id", profile.id);

  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "Can't permanently delete this listing — it has offers or messages tied to it that need to stay. Use Remove instead to hide it from buyers.",
      };
    }
    return { error: error.message };
  }

  // listing_media rows are already gone (cascade) — the actual uploaded photo files in Storage
  // are a separate thing and don't cascade, so remove them explicitly or they'd sit orphaned.
  if (media?.length) {
    await supabase.storage.from("listings").remove(media.map((m) => m.storage_key));
  }

  revalidatePath("/");
  revalidatePath("/my-account/my-listings");
  return { error: null };
}
