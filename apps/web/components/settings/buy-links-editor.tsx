"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Ad = { id: string; title: string; url: string };

function validUrl(raw: string): boolean {
  if (!raw.trim()) return true; // empty = no link
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && u.hostname.includes(".");
  } catch {
    return false;
  }
}

function host(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

// Any seller: edit the "Buy it at …" link of many ads at once. Pick ads, then set one link
// for all of them, remove it, or replace part of their links (e.g. one shop's address for
// another); or edit a single ad's link in its row. Nothing is stored until Save.
export function BuyLinksEditor({
  ads,
  labels,
  action,
}: {
  ads: Ad[];
  labels: Record<string, string>;
  action: (formData: FormData) => void | Promise<void>;
}) {
  const t = (k: string, n?: number) => (labels[k] ?? k).replace("{n}", String(n ?? ""));
  const original = useMemo(() => new Map(ads.map((a) => [a.id, a.url])), [ads]);
  const [urls, setUrls] = useState<Record<string, string>>(() => Object.fromEntries(ads.map((a) => [a.id, a.url])));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [site, setSite] = useState("all");
  const [newLink, setNewLink] = useState("");
  const [find, setFind] = useState("");
  const [replaceWith, setReplaceWith] = useState("");

  const sites = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of ads) {
      const h = host(a.url) || "";
      counts.set(h, (counts.get(h) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [ads]);

  const shown = ads.filter((a) => {
    if (query && !a.title.toLowerCase().includes(query.toLowerCase())) return false;
    if (site !== "all" && (host(original.get(a.id) ?? "") || "") !== site) return false;
    return true;
  });
  const allShownSelected = shown.length > 0 && shown.every((a) => selected.has(a.id));

  const changed = ads.filter((a) => (urls[a.id] ?? "").trim() !== a.url);
  const invalid = changed.filter((a) => !validUrl(urls[a.id] ?? ""));

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleShown() {
    setSelected((s) => {
      const next = new Set(s);
      for (const a of shown) {
        if (allShownSelected) next.delete(a.id);
        else next.add(a.id);
      }
      return next;
    });
  }

  function update(fn: (current: string) => string) {
    setUrls((u) => {
      const next = { ...u };
      for (const id of selected) next[id] = fn(next[id] ?? "");
      return next;
    });
  }

  const changes = JSON.stringify(changed.map((a) => ({ id: a.id, url: (urls[a.id] ?? "").trim() })));
  const none = selected.size === 0;

  if (!ads.length) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
        <p className="rounded-xl bg-muted/50 px-4 py-6 text-center text-sm">{t("none")}</p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">{t("intro")}</p>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-11 ps-9" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("site")}>
          {[["all", ads.length] as [string, number], ...sites].map(([h, n]) => (
            <button
              key={h || "none"}
              type="button"
              onClick={() => setSite(h)}
              aria-pressed={site === h}
              className={cn(
                "h-11 rounded-full border px-3 text-sm transition-colors",
                site === h ? "border-[#008848] bg-[#008848]/10 font-medium text-[#046637]" : "hover:bg-muted",
              )}
            >
              {h === "all" ? t("all") : h || t("noLink")} <span className="text-muted-foreground">({n})</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-xl bg-muted/50 p-4">
        <p className="text-sm font-medium">{none ? t("pickFirst") : t("selected", selected.size)}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="bulk-link">{t("newLink")}</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="bulk-link" type="url" inputMode="url" value={newLink} onChange={(e) => setNewLink(e.target.value)} placeholder="https://" className="h-11" />
            <Button type="button" variant="outline" className="h-11" disabled={none || !newLink.trim() || !validUrl(newLink)} onClick={() => update(() => newLink.trim())}>
              {t("apply")}
            </Button>
            <Button type="button" variant="outline" className="h-11" disabled={none} onClick={() => update(() => "")}>
              {t("remove")}
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="bulk-find">{t("find")}</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input id="bulk-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="meetlearn.com" className="h-11" />
            <Input aria-label={t("with")} value={replaceWith} onChange={(e) => setReplaceWith(e.target.value)} placeholder={t("with")} className="h-11" />
            <Button type="button" variant="outline" className="h-11" disabled={none || !find} onClick={() => update((u) => u.split(find).join(replaceWith))}>
              {t("replace")}
            </Button>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <label className="flex items-center gap-3 border-b bg-muted/40 px-4 py-2.5 text-sm font-medium">
          <input type="checkbox" checked={allShownSelected} onChange={toggleShown} className="size-4 accent-[#008848]" />
          {t("selectAll")} <span className="text-muted-foreground">({shown.length})</span>
        </label>
        {shown.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>}
        <ul className="max-h-[32rem] divide-y overflow-y-auto">
          {shown.map((a) => {
            const value = urls[a.id] ?? "";
            const dirty = value.trim() !== a.url;
            const bad = !validUrl(value);
            return (
              <li key={a.id} className={cn("flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center", dirty && "bg-[#008848]/5")}>
                <label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
                  <input type="checkbox" checked={selected.has(a.id)} onChange={() => toggle(a.id)} className="size-4 shrink-0 accent-[#008848]" />
                  <span className="truncate" title={a.title}>{a.title}</span>
                </label>
                <div className="flex items-center gap-2 sm:w-[55%]">
                  <Input
                    type="url"
                    inputMode="url"
                    value={value}
                    onChange={(e) => setUrls((u) => ({ ...u, [a.id]: e.target.value }))}
                    placeholder={t("noLink")}
                    aria-label={`${t("link")}: ${a.title}`}
                    aria-invalid={bad || undefined}
                    className={cn("h-10 text-xs", bad && "border-destructive")}
                  />
                  <a href={`/listings/${a.id}`} target="_blank" rel="noopener noreferrer" aria-label={`${t("viewAd")}: ${a.title}`} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground">
                    <ExternalLink className="size-4" aria-hidden />
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <input type="hidden" name="changes" value={changes} />
      {invalid.length > 0 && <p role="alert" className="text-sm text-destructive">{t("invalidUrl")}</p>}
      <div className="sticky bottom-0 -mx-5 flex flex-col gap-2 border-t bg-card px-5 py-3 sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="text-sm text-muted-foreground">{changed.length === 1 ? t("changeOne") : changed.length ? t("changes", changed.length) : t("noChanges")}</p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11" disabled={!changed.length} onClick={() => setUrls(Object.fromEntries(ads.map((a) => [a.id, a.url])))}>
            {t("undo")}
          </Button>
          <Button type="submit" className="h-11" disabled={!changed.length || invalid.length > 0}>
            {t("save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
