// Labels for the reply form under a received review (components/account/review-reply-form.tsx),
// filled from "FeedbackPage" messages on the server and passed in as props.
export type ReviewReplyLabels = {
  reply: string;
  placeholder: string;
  send: string;
  sending: string;
  cancel: string;
  errShort: string;
  errLong: string;
  errNotAllowed: string;
};

export function reviewReplyLabels(t: (key: string) => string): ReviewReplyLabels {
  return {
    reply: t("replyButton"),
    placeholder: t("replyPlaceholder"),
    send: t("replySend"),
    sending: t("replySending"),
    cancel: t("replyCancel"),
    errShort: t("replyErrShort"),
    errLong: t("replyErrLong"),
    errNotAllowed: t("replyErrNotAllowed"),
  };
}
