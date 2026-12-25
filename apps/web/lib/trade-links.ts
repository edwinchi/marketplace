import { getAllCategoryNodes } from "@/lib/categories";
import { breadcrumbSlugPath } from "@/lib/slug";

// Local trades (owner, 2026-12-25): the categories a tradesperson from /list-your-service is listed in,
// linked from the sign-up page and from the services and miscellaneous category pages, which in turn
// invite tradespeople to sign up. Names come from the category tree, so they follow the visitor's language.
export const SERVICES_ROOT_KEY = "services-trades";
export const TRADE_PROMO_ROOT_KEYS: ReadonlySet<string> = new Set([SERVICES_ROOT_KEY, "miscellaneous"]);

const TRADE_KEYS = [
  "loodgieters-en-installateurs",
  "elektriciens",
  "timmerlieden-en-meubelmakers",
  "reparatie-en-onderhoud-sloten",
  "schilders-en-behangers",
  "klussers-en-klusbedrijven",
  "dakdekkers-en-rietdekkers",
  "stukadoors-en-tegelzetters",
  "tuinmannen-en-stratenmakers",
  "aannemers",
  "cleaning",
  "moving",
].map((k) => `${SERVICES_ROOT_KEY}-${k}`);

export type TradeLink = { id: string; name: string; href: string };

export async function getTradeLinks(): Promise<{ root: { id: string; name: string } | null; links: TradeLink[] }> {
  const nodes = await getAllCategoryNodes();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const byKey = new Map(nodes.map((n) => [n.stableKey, n]));
  const ancestorsOf = (parentId: string | null) => {
    const path: { name: string }[] = [];
    for (let c = parentId ? byId.get(parentId) : undefined; c; c = c.parentId ? byId.get(c.parentId) : undefined) path.unshift(c);
    return path;
  };
  const links = TRADE_KEYS.flatMap((key) => {
    const n = byKey.get(key);
    return n ? [{ id: n.id, name: n.name, href: `/categories/${breadcrumbSlugPath(ancestorsOf(n.parentId), n.name, n.id)}` }] : [];
  });
  const root = byKey.get(SERVICES_ROOT_KEY);
  return { root: root ? { id: root.id, name: root.name } : null, links };
}
