// Client-safe part of lib/labels.ts.
export type Labels = Record<string, string>;

// "{max} photos" + { max: 4 } -> "4 photos" (simple placeholders only, no plural rules).
export function fill(template: string | undefined, vars: Record<string, string | number> = {}): string {
  return (template ?? "").replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}
