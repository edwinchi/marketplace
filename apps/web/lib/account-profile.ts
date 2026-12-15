import { createServiceClient } from "@/lib/supabase/service";
import { resolveMediaUrl } from "@/lib/media";

// Profile fields used by Settings, the account sidebar and the public shop. Read with the service
// client and limited to the columns each caller needs. The columns from 20260101010700 (photo,
// company, chat/feedback switches) are read in a separate, best-effort query, so these pages keep
// working before that migration has run.

export type AccountProfile = {
  id: string;
  username: string;
  displayName: string;
  accountType: string;
  createdAt: string;
  websiteUrl: string | null;
  countryCode: string | null;
  city: string | null;
  phoneNumber: string | null;
  whatsappEnabled: boolean;
  lastSeen: string | null;
  avatarPath: string | null;
  businessName: string | null;
  businessAbout: string | null;
  chatsDisabled: boolean;
  reviewsDisabled: boolean;
  status: string;
  // Joined less than 30 days ago ("New on MarketitNow").
  isNew: boolean;
};

export function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export function avatarUrl(path: string | null | undefined): string | null {
  return path ? resolveMediaUrl(path, process.env.NEXT_PUBLIC_SUPABASE_URL!) : null;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export async function getAccountProfile(by: { id: string } | { username: string }): Promise<AccountProfile | null> {
  const supabase = createServiceClient();
  const base = supabase
    .from("profiles")
    .select("id, username, display_name, account_type, created_at, website_url, country_code, preferred_city, phone_number, whatsapp_enabled, last_seen_at, status");
  const { data: row } = await ("id" in by ? base.eq("id", by.id) : base.eq("username", by.username)).maybeSingle();
  if (!row) return null;

  const { data: extra } = await supabase
    .from("profiles")
    .select("avatar_path, business_name, business_about, chats_disabled, reviews_disabled")
    .eq("id", row.id)
    .maybeSingle();

  const lastSeenAt = row.last_seen_at ? new Date(row.last_seen_at).getTime() : null;
  const age = lastSeenAt ? Date.now() - lastSeenAt : null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    accountType: row.account_type,
    createdAt: row.created_at,
    websiteUrl: row.website_url,
    countryCode: row.country_code,
    city: row.preferred_city,
    phoneNumber: row.phone_number,
    whatsappEnabled: row.whatsapp_enabled,
    // Same coarse buckets as profiles_public: never the exact time.
    lastSeen: age == null ? null : age < 86_400_000 ? "today" : age < 7 * 86_400_000 ? "week" : age < 30 * 86_400_000 ? "month" : null,
    avatarPath: extra?.avatar_path ?? null,
    businessName: extra?.business_name ?? null,
    businessAbout: extra?.business_about ?? null,
    chatsDisabled: extra?.chats_disabled ?? false,
    reviewsDisabled: extra?.reviews_disabled ?? false,
    status: row.status,
    isNew: Date.now() - new Date(row.created_at).getTime() < 30 * 86_400_000,
  };
}
