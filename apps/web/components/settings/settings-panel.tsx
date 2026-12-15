import type { ReactNode } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, CheckCircle2, CircleAlert } from "lucide-react";

const OK = new Set(["saved", "deleted"]);
const KNOWN = new Set(["saved", "deleted", "failed", "missing", "invalid", "photo", "short", "mismatch", "wrong", "fee", "limit", "delivery-limit", "not-business"]);

// The white card every settings page sits in: a header with the title (and an optional back link
// and icon), a one-line result message from ?status=, and the page body.
export async function SettingsPanel({
  title,
  icon,
  back,
  status,
  children,
}: {
  title: string;
  icon?: ReactNode;
  back?: string;
  status?: string;
  children: ReactNode;
}) {
  const t = await getTranslations("Settings.status");
  const tc = await getTranslations("Common");
  const msg = status && KNOWN.has(status) ? t(status) : null;
  const ok = status ? OK.has(status) : false;

  return (
    <section className="overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-foreground/10">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4 sm:px-6">
        <h1 className="flex items-center gap-2.5 text-lg font-semibold">
          {back && (
            <Link href={back} aria-label={tc("back")} className="-ms-1 rounded-md p-1 text-brand-green transition-colors hover:bg-brand-green/10">
              <ArrowLeft className="size-5 rtl:-scale-x-100" />
            </Link>
          )}
          {icon && <span className="text-brand-green *:size-5">{icon}</span>}
          {title}
        </h1>
        {msg && ok && (
          <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-[#008848]/10 px-3 py-1 text-xs font-medium text-[#046637]">
            <CheckCircle2 className="size-3.5" /> {msg}
          </span>
        )}
      </header>
      {msg && !ok && (
        <p role="alert" className="flex items-center gap-2 border-b bg-destructive/5 px-6 py-2.5 text-sm text-destructive">
          <CircleAlert className="size-4 shrink-0" /> {msg}
        </p>
      )}
      <div className="px-5 py-6 sm:px-6">{children}</div>
    </section>
  );
}

// Narrow centred column for forms, like the reference layout.
export function FormColumn({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex w-full max-w-md flex-col gap-5">{children}</div>;
}
