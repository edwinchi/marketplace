"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUserAndProfile } from "@/lib/supabase/profile";
import { createServiceClient } from "@/lib/supabase/service";
import { cleanBuyUrl } from "@/lib/partner-sellers";
import { checkRateLimit } from "@/lib/rate-limit";
import type { Json } from "@/lib/supabase/database.types";

const PATH = "/settings/buy-links";
const MAX_CHANGES = 1000;

function done(status: string): never {
  revalidatePath(PATH);
  redirect(`${PATH}?status=${status}`);
}

// Saves the buy links changed on the Buy links page. Users can't write listings.metadata
// themselves (column grants), so this writes with the service key: only to the signed-in seller's
// own ads, only full https links, and rate limited.
export async function saveBuyLinks(formData: FormData) {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile) redirect(`/login?next=${PATH}`);
  if (!(await checkRateLimit(`buy-links:${profile.id}`, 30, 3600))) done("failed");

  let parsed: unknown;
  try {
    parsed = JSON.parse(String(formData.get("changes") ?? "[]"));
  } catch {
    done("invalid");
  }
  if (!Array.isArray(parsed) || parsed.length > MAX_CHANGES) done("invalid");

  // id -> new link (null = remove the link). Anything that isn't a full https link is refused.
  const changes = new Map<string, string | null>();
  for (const item of parsed as unknown[]) {
    const { id, url } = (item ?? {}) as { id?: unknown; url?: unknown };
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) done("invalid");
    const raw = typeof url === "string" ? url.trim() : "";
    const clean = raw ? cleanBuyUrl(raw) : null;
    if (raw && !clean) done("invalid");
    changes.set(id, clean);
  }
  if (!changes.size) done("saved");

  const db = createServiceClient();
  const ids = [...changes.keys()];
  const rows: { id: string; metadata: Json }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("listings")
      .select("id, metadata")
      .eq("seller_id", profile.id)
      .in("id", ids.slice(i, i + 200));
    if (error) done("failed");
    rows.push(...(data ?? []));
  }

  let failed = false;
  for (let i = 0; i < rows.length; i += 20) {
    const results = await Promise.all(
      rows.slice(i, i + 20).map((row) => {
        const meta = { ...((row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata) ? row.metadata : {}) as Record<string, Json>) };
        const url = changes.get(row.id);
        if (url) meta.buy_url = url;
        else delete meta.buy_url;
        return db.from("listings").update({ metadata: meta }).eq("id", row.id).eq("seller_id", profile.id);
      }),
    );
    if (results.some((r) => r.error)) failed = true;
  }

  for (const row of rows) revalidatePath(`/listings/${row.id}`);
  done(failed ? "failed" : "saved");
}
