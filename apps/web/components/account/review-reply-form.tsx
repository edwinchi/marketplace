"use client";

import { useActionState, useState } from "react";
import { MessageSquareReply } from "lucide-react";
import { replyToReview, type ReplyState } from "@/app/experiences/reply-actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ReviewReplyLabels } from "@/lib/review-reply-labels";

const initial: ReplyState = { error: null, done: false };

// One public reply to a review you received. Hidden again once it's posted; the page then shows
// the reply itself under the review.
export function ReviewReplyForm({ reviewId, labels }: { reviewId: string; labels: ReviewReplyLabels }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(replyToReview.bind(null, reviewId), initial);

  if (state.done) return null;
  if (!open) {
    return (
      <Button type="button" variant="outline" size="sm" className="mt-1 w-fit gap-1.5" onClick={() => setOpen(true)}>
        <MessageSquareReply className="size-3.5" />
        {labels.reply}
      </Button>
    );
  }

  const error =
    state.error === "too_short" ? labels.errShort : state.error === "too_long" ? labels.errLong : state.error === "not_allowed" ? labels.errNotAllowed : null;

  return (
    <form action={formAction} className="mt-1 flex flex-col gap-2">
      <Textarea name="reply" required minLength={2} maxLength={1000} rows={3} placeholder={labels.placeholder} aria-label={labels.reply} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? labels.sending : labels.send}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)}>
          {labels.cancel}
        </Button>
      </div>
    </form>
  );
}
