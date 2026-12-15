import { getMessages } from "next-intl/server";
import type { Labels } from "@/lib/labels-client";

// Server-side helper: one namespace's plain strings, to hand to a client component as props
// (so big, page-specific namespaces aren't shipped to every page; see lib/client-messages.ts).
export async function getLabels(namespace: string, sub?: string): Promise<Labels> {
  const all = (await getMessages()) as Record<string, unknown>;
  let node = all[namespace] as Record<string, unknown> | undefined;
  if (sub) node = node?.[sub] as Record<string, unknown> | undefined;
  return Object.fromEntries(Object.entries(node ?? {}).filter(([, v]) => typeof v === "string")) as Labels;
}
