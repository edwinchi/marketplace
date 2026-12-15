import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Star } from "lucide-react";

export type ReviewItem = {
  id: string;
  rating: number;
  comment: string | null;
  tags: string[];
  createdAt: string;
  otherName: string;
  otherUsername: string | null;
};

// A plain list of reviews: stars, who (the reviewer, or for "sent" the person reviewed), date,
// tags and comment. Shared by My account > Feedback and the public shop page.
export async function ReviewList({ items }: { items: ReviewItem[] }) {
  const [t, locale] = await Promise.all([getTranslations("FeedbackPage"), getLocale()]);
  return (
    <ul className="divide-y">
      {items.map((r) => (
        <li key={r.id} className="flex flex-col gap-1.5 py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-0.5" role="img" aria-label={t("stars", { count: r.rating })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} className={n <= r.rating ? "size-4 fill-[#e89818] text-[#e89818]" : "size-4 text-muted-foreground/40"} />
              ))}
            </span>
            <time dateTime={r.createdAt} className="text-xs text-muted-foreground">
              {new Date(r.createdAt).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}
            </time>
          </div>
          <p className="text-sm font-medium">
            {r.otherUsername ? (
              <Link href={`/shop/${r.otherUsername}`} className="hover:text-brand-green hover:underline">
                {r.otherName}
              </Link>
            ) : (
              r.otherName
            )}
          </p>
          {r.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {r.tags.map((tag) => (
                <span key={tag} className="rounded-full bg-[#008848]/10 px-2 py-0.5 text-[11px] font-medium text-[#046637]">
                  {tag}
                </span>
              ))}
            </div>
          )}
          {r.comment && <p className="text-sm/6 text-muted-foreground">{r.comment}</p>}
        </li>
      ))}
    </ul>
  );
}
