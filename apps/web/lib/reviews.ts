import { createServiceClient } from "@/lib/supabase/service";
import type { ReviewItem } from "@/components/account/review-list";

// Reviews a profile received or sent, with the other person's public name. Reviews are public on
// MarketitNow (shown on every seller's page), so the service client only saves a join.
export async function getReviews(profileId: string, direction: "received" | "sent"): Promise<ReviewItem[]> {
  const supabase = createServiceClient();
  const mine = direction === "received" ? "reviewee_profile_id" : "reviewer_profile_id";
  const { data: rows } = await supabase
    .from("reviews")
    .select("id, rating, comment, positive_tags, created_at, reviewer_profile_id, reviewee_profile_id, seller_reply, seller_reply_at")
    .eq(mine, profileId)
    .order("created_at", { ascending: false })
    .limit(200);
  const otherIds = [...new Set((rows ?? []).map((r) => (direction === "received" ? r.reviewer_profile_id : r.reviewee_profile_id)))];
  const { data: people } = otherIds.length
    ? await supabase.from("profiles_public").select("id, display_name, username").in("id", otherIds)
    : { data: [] };
  const byId = new Map((people ?? []).map((p) => [p.id, p]));
  return (rows ?? []).map((r) => {
    const other = byId.get(direction === "received" ? r.reviewer_profile_id : r.reviewee_profile_id);
    return {
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      tags: r.positive_tags ?? [],
      createdAt: r.created_at,
      otherName: other?.display_name || other?.username || "MarketitNow",
      otherUsername: other?.username ?? null,
      reply: r.seller_reply,
      replyAt: r.seller_reply_at,
    };
  });
}
