// Why a signed-out visitor is being asked to sign in ("?why=save"), so the sign-in page can say
// so ("Create a free account to save this ad") and send them back to where they were ("next").
export const AUTH_INTENTS = ["save", "message", "call", "whatsapp", "offer", "callback", "report"] as const;
export type AuthIntent = (typeof AUTH_INTENTS)[number];

export function parseAuthIntent(raw: unknown): AuthIntent | null {
  return typeof raw === "string" && (AUTH_INTENTS as readonly string[]).includes(raw) ? (raw as AuthIntent) : null;
}

export function signInHref(why: AuthIntent, next?: string | null): string {
  const params = new URLSearchParams({ why });
  if (next) params.set("next", next);
  return `/login?${params.toString()}`;
}

// The page the visitor is on right now, for client components (path and query, no domain).
export function currentPath(): string {
  return typeof window === "undefined" ? "/" : window.location.pathname + window.location.search;
}
