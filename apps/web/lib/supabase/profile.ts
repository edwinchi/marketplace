import { cache } from "react";
import { after } from "next/server";
import { createClient } from "./server";
import { createServiceClient } from "./service";

// Uncached: Server Actions and route handlers use this, because some of them change the session
// or the profile and must then read the new state within the same request.
export async function getCurrentUserAndProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { user: null, profile: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name, account_type, website_url")
    .eq("auth_user_id", user.id)
    .single();

  return { user, profile };
}

// Rendering only (pages, layouts, Server Components): memoised per request with React cache(),
// so the header, footer, layout and page share ONE auth check + profile query. Before this each
// of them ran its own: 3-4 identical Supabase round trips per signed-in page view.
export const getCurrentUserAndProfileForRender = cache(async () => {
  const result = await getCurrentUserAndProfile();
  const profileId = result.profile?.id;
  // "Last seen" on this user's ads (lib/seller-trust.ts). After the response, at most once per
  // 10 minutes, and best-effort: an error (e.g. the column not deployed yet) is ignored.
  if (profileId) {
    after(async () => {
      const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      await createServiceClient()
        .from("profiles")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("id", profileId)
        .or(`last_seen_at.is.null,last_seen_at.lt.${tenMinutesAgo}`);
    });
  }
  return result;
});
