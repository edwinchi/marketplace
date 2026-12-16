// The Orders-namespace keys the buyer's confirm / report-a-problem controls need. The server page
// translates these and passes them as props (components/order-protection-actions.tsx), so the
// whole namespace, which also holds server-only notification text, isn't shipped to the browser.
export const ORDER_ACTION_LABELS = [
  "confirmedDone", "reportedDone", "confirmQuestion", "working", "confirmYes", "cancel", "actionFailed", "reportLabel",
  "reportPlaceholder", "reportSend", "reportTooShort", "confirmButton", "reportButton",
] as const;
export type OrderActionLabels = Record<(typeof ORDER_ACTION_LABELS)[number], string>;
