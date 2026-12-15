import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { DEPARTMENTS, iconSrc } from "@/lib/departments";
import { FOOTER_COUNTRIES } from "@/lib/footer-countries";
import { SOCIAL_LINKS } from "@/lib/social-links";
import { FooterSkyline } from "@/components/footer-skyline";

// Layout follows the familiar marketplace footer (link columns, a full policy list, a strip of the
// markets served), drawn in MarketitNow's own style: an original skyline flowing into a green
// band, brand navy/orange accents, and country outline maps instead of flags. No app-store badges:
// MarketitNow installs as a web app from /app, so every link here leads somewhere real.
export async function Footer() {
  const { user } = await getCurrentUserAndProfileForRender();
  const [t, tNav, tDept, locale] = await Promise.all([
    getTranslations("Footer"),
    getTranslations("Nav"),
    getTranslations("Departments"),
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
      <div className="bg-[#00602f] pb-16 text-white md:pb-0">
        <div className="mx-auto grid w-full max-w-[1600px] grid-cols-2 gap-x-6 gap-y-8 px-4 py-10 sm:px-6 lg:grid-cols-5 lg:px-8">
          <div className="col-span-2 lg:col-span-1">
            <p className="text-lg font-bold">MarketitNow</p>
            <p className="mt-2 text-sm text-white/80">{t("tagline")}</p>
            <Link
              href="/listings/new"
              className="mt-4 inline-flex h-9 items-center rounded-lg bg-[#e89818] px-4 text-sm font-semibold text-[#082040] transition-colors hover:bg-[#f0a92e]"
            >
              {t("sellNow")}
            </Link>
          </div>

          <FooterColumn title={t("supportCol")}>
            <FooterLink href="/help">{tNav("helpInfo")}</FooterLink>
            <FooterLink href="/safety">{tNav("safetyCenter")}</FooterLink>
            <FooterLink href="/feedback">{tNav("feedback")}</FooterLink>
            <li>
              <a href="mailto:getsupport@marketitnow.net" className="text-white/85 transition-colors hover:text-white hover:underline">
                {t("emailUs")}
              </a>
            </li>
          </FooterColumn>

          <FooterColumn title={t("resourcesCol")}>
            <FooterLink href="/welcome">{tNav("howItWorks")}</FooterLink>
            <FooterLink href="/documents/car-sale-agreement">{t("saleAgreement")}</FooterLink>
            <FooterLink href="/documents/car-sale-receipt">{t("paymentReceipt")}</FooterLink>
            <FooterLink href="/documents/buying-checklist">{t("buyingChecklist")}</FooterLink>
          </FooterColumn>

          <FooterColumn title={t("legalCol")}>
            <FooterLink href="/terms">{tNav("terms")}</FooterLink>
            <FooterLink href="/privacy">{tNav("privacy")}</FooterLink>
            <FooterLink href="/cookies">{t("cookiePolicy")}</FooterLink>
            <FooterLink href="/billing">{t("billingPolicy")}</FooterLink>
            <FooterLink href="/candidate-privacy">{t("candidatePrivacy")}</FooterLink>
            <FooterLink href="/copyright">{t("copyrightPolicy")}</FooterLink>
            <FooterLink href="/data-deletion">{tNav("dataDeletion")}</FooterLink>
          </FooterColumn>

          <div>
            <h2 className="mb-3 text-sm font-semibold tracking-wide uppercase">{t("appCol")}</h2>
            <p className="text-sm text-white/80">{t("appBody")}</p>
            <Link
              href="/app"
              className="mt-3 inline-flex h-9 items-center rounded-lg border border-white/70 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/10"
            >
              {t("installCta")}
            </Link>
            {SOCIAL_LINKS.length > 0 && (
              <>
                <h2 className="mt-6 mb-3 text-sm font-semibold tracking-wide uppercase">{t("followUs")}</h2>
                <ul className="flex flex-col gap-2 text-sm">
                  {SOCIAL_LINKS.map((l) => (
                    <li key={l.label}>
                      <a href={l.href} target="_blank" rel="noopener noreferrer" className="text-white/85 transition-colors hover:text-white hover:underline">
                        {l.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>

        {/* Major economies MarketitNow serves: each outline (Natural Earth) filled with its flag
            (flag-icons, MIT). Generated files in public/maps. */}
        <div className="border-t border-white/15">
          <div className="mx-auto w-full max-w-[1600px] px-4 py-8 sm:px-6 lg:px-8">
            <h2 className="mb-5 text-center text-sm font-semibold">{t("countriesTitle")}</h2>
            <div className="flex flex-col gap-6">
              {regions.map(({ region, countries }) => (
                <div key={region}>
                  <p className="mb-3 text-center text-xs font-semibold tracking-wide text-[#f5c46b] uppercase">{t(region)}</p>
                  <ul className="flex flex-wrap justify-center gap-x-2 gap-y-3">
                    {countries.map((c) => (
                      <li key={c.code} className="flex w-20 flex-col items-center gap-1.5 text-center">
                        <Image src={`/maps/${c.code.toLowerCase()}.svg`} alt="" width={40} height={40} unoptimized className="size-10 drop-shadow-sm" />
                        <span className="text-[11px] leading-tight text-white/85">{c.name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="border-t border-white/15">
          <div className="mx-auto w-full max-w-[1600px] px-4 py-6 text-center text-xs text-pretty text-white/75 sm:px-6 lg:px-8">
            <p className="mx-auto max-w-2xl">{t("disclaimer")}</p>
            <p className="mx-auto mt-1 max-w-2xl">
              {t("tradeSafely")}{" "}
              <Link href="/safety" className="underline hover:text-white">{t("safetyCenter")}</Link> {t("beforeMeeting")}
            </p>
            <p className="mt-3">&copy; {new Date().getFullYear()} MarketitNow. {t("rightsReserved")}</p>
            <p className="mt-1">{t("companyLine", { kvk: "89423496" })}</p>
            <p className="mt-1">
              {t("developedBy")}{" "}
              <a href="https://station9x.apps-pilot.nl/" target="_blank" rel="noopener noreferrer" className="underline hover:text-white">
                station9x
              </a>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="mb-3 text-sm font-semibold tracking-wide uppercase">{title}</h2>
      <ul className="flex flex-col gap-2 text-sm">{children}</ul>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link href={href} className="text-white/85 transition-colors hover:text-white hover:underline">
        {children}
      </Link>
    </li>
  );
}
