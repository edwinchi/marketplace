import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { viewerKey } from "@/lib/listing-events";
import { isInternalEmail } from "@/lib/admin";

// Post-an-ad funnel (table post_ad_funnel, 20260101010900): start = opened "Sell now", details =
// reached the details step, done = published an ad. One row per person, step and day, keyed by a
// salted per-day hash. Best effort: before the migration has run, or on any error, nothing breaks.
export type PostAdStep = "start" | "details" | "done";

export function recordPostAdStep(user: { email?: string | null }, profileId: string | null | undefined, step: PostAdStep): Promise<void> {
  if (isInternalEmail(user.email)) return Promise.resolve();
  const key = viewerKey({ profileId });
  if (!key) return Promise.resolve();
  return Promise.resolve(
    createServiceClient()
      .from("post_ad_funnel")
      .upsert({ step, viewer_key: key }, { onConflict: "day,step,viewer_key", ignoreDuplicates: true })
      .then(({ error }) => {
        if (error) console.error("Failed to record post-ad step:", error.message);
      }),
  );
}

// People per step over the last `days` days (a person counts once per step per day). null when
// the table isn't there yet.
export async function getPostAdFunnel(days = 14): Promise<Record<PostAdStep, number> | null> {
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const counts: Record<PostAdStep, number> = { start: 0, details: 0, done: 0 };
  for (let from = 0; ; from += 1000) {
    const { data, error } = await createServiceClient().from("post_ad_funnel").select("step").gte("day", since).range(from, from + 999);
    if (error) return null;
    for (const r of data ?? []) if (r.step in counts) counts[r.step as PostAdStep]++;
    if (!data || data.length < 1000) return counts;
  }
}
