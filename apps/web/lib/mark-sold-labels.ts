// Labels for the "Mark as sold" dialog and the Relist button (components/mark-sold-dialog.tsx).
// Server pages fill them from the "Listing.soldDialog" messages and pass them in as props, so the
// client bundle doesn't need the Listing namespace.
export type MarkSoldLabels = {
  button: string;
  title: string;
  body: string;
  here: string;
  elsewhere: string;
  cancel: string;
  saving: string;
  relist: string;
  relistRenew: string;
  relisting: string;
};

export const MARK_SOLD_LABEL_KEYS = [
  "button",
  "title",
  "body",
  "here",
  "elsewhere",
  "cancel",
  "saving",
  "relist",
  "relistRenew",
  "relisting",
] as const satisfies readonly (keyof MarkSoldLabels)[];

export function markSoldLabels(t: (key: string) => string): MarkSoldLabels {
  return Object.fromEntries(MARK_SOLD_LABEL_KEYS.map((k) => [k, t(`soldDialog.${k}`)])) as MarkSoldLabels;
}
