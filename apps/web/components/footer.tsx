import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { DEPARTMENTS, iconSrc } from "@/lib/departments";
import { FOOTER_COUNTRIES } from "@/lib/footer-countries";
import { SOCIAL_LINKS } from "@/lib/social-links";
import { ArrowRight, BookOpen, Download, LifeBuoy, Scale, ShieldCheck, Smartphone, Tag } from "lucide-react";
import { FooterSkyline } from "@/components/footer-skyline";
import { SocialIcon } from "@/components/social-icon";

// Layout follows the familiar marketplace footer (link columns, a full policy list, a strip of the
// markets served), drawn in MarketitNow's own style: an original skyline flowing into a green
// band, brand navy/orange accents, and country outline maps instead of flags. No app-store badges:
// MarketitNow installs as a web app from /app, so every link here leads somewhere real.
export async function Footer() {
  const { user } = await getCurrentUserAndProfileForRender();
  const [t, tNav, tDept, tTravel, locale] = await Promise.all([
    getTranslations("Footer"),
    getTranslations("Nav"),
    getTranslations("Departments"),
    getTranslations("Travel"),
    getLocale(),
  ]);
  const regionNames = new Intl.DisplayNames([locale], { type: "region" });
  const regions = (["africa", "europe"] as const).map((region) => ({
    region,
    countries: FOOTER_COUNTRIES.filter((c) => c.region === region).map((c) => ({ ...c, name: regionNames.of(c.code) ?? c.code })),
  }));

  return (
    <footer className="mt-16 print:hidden">
      {/* Browsing is sign-in-gated site-wide (proxy.ts), so the department links only show to
          signed-in visitors; for anyone else they would bounce straight to /login. */}
      {user && (
        <div className="@container mx-auto w-full max-w-[1600px] px-4 pt-10 pb-6 sm:px-6 lg:px-8">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-[#082040]">
            <span className="flex h-3 w-6 overflow-hidden rounded-full">
              <span className="flex-1" style={{ backgroundColor: "color-mix(in oklch, #082040 80%, var(--background))" }} />
              <span className="flex-1" style={{ backgroundColor: "color-mix(in oklch, #e89818 80%, var(--background))" }} />
              <span className="flex-1" style={{ backgroundColor: "color-mix(in oklch, #008848 80%, var(--background))" }} />
            </span>
            {t("departmentsTitle")}
          </h2>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-1 @sm:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4 @7xl:grid-cols-5">
            {DEPARTMENTS.map((d) => (
              <li key={d.key}>
                <Link
                  href={`/departments/${d.key}`}
                  className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-brand-green/10 hover:text-foreground"
                >
                  <Image src={iconSrc(d.icon)} alt="" width={24} height={24} className="size-6 shrink-0" />
                  {tDept(d.key)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="text-[#00602f]">
        <FooterSkyline className="block h-16 w-full sm:h-20" />
      </div>
      <div className="relative isolate overflow-hidden bg-[#00602f] pb-16 text-white md:pb-0">
        {/* Soft light from the bottom corner (the top edge stays the skyline colour) and a faint dot texture that fades out downwards. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-radial-[at_50%_100%] from-[#0d8a4a]/60 via-transparent to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle,rgb(255_255_255/0.07)_1px,transparent_1px)] bg-size-[18px_18px] mask-b-from-10% mask-b-to-70%"
        />

        <div className="@container mx-auto w-full max-w-[1600px] px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 @4xl:grid-cols-[1.3fr_1fr_1fr_1.2fr_1.3fr] @4xl:gap-x-10">
            <div className="col-span-2 flex flex-col items-center text-center @4xl:col-span-1 @4xl:items-start @4xl:text-start">
              <p className="flex items-center gap-2 text-xl font-bold tracking-tight text-shadow-sm">
                <span aria-hidden="true" className="flex h-3 w-7 overflow-hidden rounded-full ring-1 ring-white/30">
                  <span className="flex-1 bg-[#082040]" />
                  <span className="flex-1 bg-[#e89818]" />
                  <span className="flex-1 bg-[#008848]" />
                </span>
                MarketitNow
              </p>
              <p className="mt-3 max-w-xs text-sm/6 text-pretty text-white/80">{t("tagline")}</p>
              <Link
                href="/listings/new"
                className="group mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-linear-to-b from-[#f5ae35] to-[#e89818] px-5 text-sm font-semibold text-[#082040] shadow-lg shadow-black/20 inset-shadow-sm inset-shadow-white/40 transition-all hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5c46b] motion-safe:hover:-translate-y-0.5"
              >
                <Tag className="size-4" aria-hidden="true" />
                {t("sellNow")}
                <ArrowRight className="size-4 transition-transform motion-safe:group-hover:translate-x-0.5 rtl:-scale-x-100" aria-hidden="true" />
              </Link>
            </div>

            <FooterColumn title={t("supportCol")} icon={<LifeBuoy />}>
              <FooterLink href="/help">{tNav("helpInfo")}</FooterLink>
              <FooterLink href="/safety">{tNav("safetyCenter")}</FooterLink>
              <FooterLink href="/feedback">{tNav("feedback")}</FooterLink>
              <FooterLink href="mailto:getsupport@marketitnow.net" external>
                {t("emailUs")}
              </FooterLink>
            </FooterColumn>

            <FooterColumn title={t("resourcesCol")} icon={<BookOpen />}>
              <FooterLink href="/about">{t("aboutUs")}</FooterLink>
              <FooterLink href="/welcome">{tNav("howItWorks")}</FooterLink>
              <FooterLink href="/list-your-service">{tNav("listYourService")}</FooterLink>
              <FooterLink href="/travel">{tTravel("footerLink")}</FooterLink>
              <FooterLink href="/documents/car-sale-agreement">{t("saleAgreement")}</FooterLink>
              <FooterLink href="/documents/car-sale-receipt">{t("paymentReceipt")}</FooterLink>
              <FooterLink href="/documents/buying-checklist">{t("buyingChecklist")}</FooterLink>
            </FooterColumn>

            <FooterColumn title={t("legalCol")} icon={<Scale />} wide>
              <FooterLink href="/terms">{tNav("terms")}</FooterLink>
              <FooterLink href="/privacy">{tNav("privacy")}</FooterLink>
              <FooterLink href="/cookies">{t("cookiePolicy")}</FooterLink>
              <FooterLink href="/billing">{t("billingPolicy")}</FooterLink>
              <FooterLink href="/candidate-privacy">{t("candidatePrivacy")}</FooterLink>
              <FooterLink href="/copyright">{t("copyrightPolicy")}</FooterLink>
              <FooterLink href="/data-deletion">{tNav("dataDeletion")}</FooterLink>
            </FooterColumn>

            <div className="col-span-2 @4xl:col-span-1">
              <div className="rounded-2xl bg-white/[0.07] p-5 ring-1 ring-white/15 backdrop-blur-sm inset-shadow-sm inset-shadow-white/10">
                <ColumnHeading icon={<Smartphone />}>{t("appCol")}</ColumnHeading>
                <p className="text-sm/6 text-pretty text-white/80">{t("appBody")}</p>
                <Link
                  href="/app"
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-[#00602f] shadow-md shadow-black/15 transition-all hover:bg-[#f0fff6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:hover:-translate-y-0.5"
                >
                  <Download className="size-4" aria-hidden="true" />
                  {t("installCta")}
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Major economies MarketitNow serves: each outline (Natural Earth) filled with its flag
            (flag-icons, MIT). Generated files in public/maps. */}
        <div className="border-t border-white/10">
          <div className="mx-auto w-full max-w-[1600px] px-4 py-10 sm:px-6 lg:px-8">
            <h2 className="mx-auto max-w-xl text-center font-heading text-lg font-semibold text-balance text-shadow-sm">{t("countriesTitle")}</h2>
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              {regions.map(({ region, countries }) => (
                <section key={region} aria-label={t(region)} className="rounded-3xl bg-black/10 p-4 ring-1 ring-white/10 inset-shadow-sm inset-shadow-black/10">
                  <p className="mb-3 flex justify-center">
                    <span className="rounded-full bg-[#f5c46b]/15 px-3 py-0.5 text-[11px] font-semibold tracking-[0.14em] text-[#f5c46b] uppercase ring-1 ring-[#f5c46b]/30">
                      {t(region)}
                    </span>
                  </p>
                  <ul className="grid grid-cols-5 gap-1">
                    {countries.map((c) => (
                      <li
                        key={c.code}
                        className="group flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 text-center transition-colors hover:bg-white/10"
                      >
                        <Image
                          src={`/maps/${c.code.toLowerCase()}.svg`}
                          alt=""
                          width={44}
                          height={44}
                          unoptimized
                          className="size-9 sm:size-11 drop-shadow-[0_2px_3px_rgb(0_0_0/0.35)] transition-transform duration-300 motion-safe:group-hover:scale-110 motion-safe:group-hover:-rotate-3"
                        />
                        <span className="text-[10px] leading-tight font-medium text-white/85 sm:text-[11px]">{c.name}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-white/10 bg-black/15">
          <div className="mx-auto flex w-full max-w-[1600px] flex-col items-center gap-4 px-4 py-8 text-center text-xs/5 text-pretty text-white/70 sm:px-6 lg:px-8">
            {SOCIAL_LINKS.length > 0 && (
              <nav aria-label={t("followUs")}>
                <ul className="flex flex-wrap justify-center gap-3">
                  {SOCIAL_LINKS.map((l) => (
                    <li key={l.network}>
                      <a
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={l.label}
                        title={l.label}
                        className="grid size-11 place-items-center rounded-full bg-white/90 text-[#00602f] shadow-md shadow-black/20 transition-all hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5c46b] motion-safe:hover:-translate-y-0.5"
                      >
                        <SocialIcon network={l.network} className="size-5" />
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            <div className="max-w-2xl">
              <p>{t("disclaimer")}</p>
              <p className="mt-1">
                <ShieldCheck className="me-1 inline size-3.5 -translate-y-px text-[#f5c46b]" aria-hidden="true" />
                {t("tradeSafely")}{" "}
                <Link href="/safety" className="font-medium text-white underline decoration-white/40 underline-offset-2 hover:decoration-white">
                  {t("safetyCenter")}
                </Link>{" "}
                {t("beforeMeeting")}
              </p>
            </div>
            <div>
              <p className="font-medium text-white/85">&copy; {new Date().getFullYear()} MarketitNow. {t("rightsReserved")}</p>
              <p className="mt-1">{t("companyLine", { kvk: "89423496" })}</p>
              <p className="mt-1">
                {t("developedBy")}{" "}
                <a
                  href="https://station9x.apps-pilot.nl/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-white/40 underline-offset-2 hover:text-white hover:decoration-white"
                >
                  station9x
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

function ColumnHeading({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <h2 className="mb-4 flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-white uppercase">
      {icon && <span className="grid size-7 place-items-center rounded-lg bg-white/10 text-[#f5c46b] ring-1 ring-white/15 *:size-3.5">{icon}</span>}
      <span className="relative pb-1 after:absolute after:start-0 after:bottom-0 after:h-0.5 after:w-5 after:rounded-full after:bg-[#e89818]">{children}</span>
    </h2>
  );
}

// wide: full width on small screens, with its links in two columns (a long list beside an empty
// cell looked unbalanced); a normal single column from the 5-column layout up.
function FooterColumn({ title, icon, wide, children }: { title: string; icon: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "col-span-2 @4xl:col-span-1" : undefined}>
      <ColumnHeading icon={icon}>{title}</ColumnHeading>
      <ul className={wide ? "grid grid-cols-2 gap-x-6 gap-y-2.5 text-sm @4xl:grid-cols-1" : "flex flex-col gap-2.5 text-sm"}>{children}</ul>
    </div>
  );
}

// Underline grows from the start edge on hover/focus (background-size animation, no layout shift).
const LINK_CLASS =
  "inline-block bg-linear-to-r from-current to-current bg-size-[0%_1px] bg-bottom-left bg-no-repeat py-1 text-white/80 transition-[color,background-size] duration-300 hover:bg-size-[100%_1px] hover:text-white focus-visible:bg-size-[100%_1px] focus-visible:text-white focus-visible:outline-none rtl:bg-bottom-right";

function FooterLink({ href, external, children }: { href: string; external?: boolean; children: ReactNode }) {
  return (
    <li>
      {external ? (
        <a href={href} className={LINK_CLASS}>
          {children}
        </a>
      ) : (
        <Link href={href} className={LINK_CLASS}>
          {children}
        </Link>
      )}
    </li>
  );
}
