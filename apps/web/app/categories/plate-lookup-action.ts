"use server";

import { lookupVehicleByPlate as lookupVehicleByPlateRdw, normalizePlate, type VehicleLookupResult } from "@/lib/rdw";
import { isRegcheckConfigured, lookupVehicleByPlateRegcheck, lookupVehicleGermanyByKba } from "@/lib/regcheck";
import { VEHICLE_REGISTRY_COUNTRIES } from "@/lib/vehicle-registries";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { checkRateLimit, clientIpFromHeaders } from "@/lib/rate-limit";

// RegCheck bills per lookup, and these Server Actions are publicly POST-able without signing in, so
// without a cap anyone could script them to drain the account's credits. Per-IP, RegCheck paths
// only -- the Dutch RDW lookup is free open data and stays unlimited.
const REGCHECK_LOOKUPS_PER_HOUR = 10;
async function allowRegcheckLookup(): Promise<boolean> {
  const ip = clientIpFromHeaders(await headers());
  return checkRateLimit(`regcheck-lookup:${ip}`, REGCHECK_LOOKUPS_PER_HOUR, 3600);
}

export type PlateLookupResult = { data: VehicleLookupResult | null; error: string | null };

export async function searchVehicleByPlate(plate: string, countryCode: string): Promise<PlateLookupResult> {
  // Messages in the visitor's site language.
  const t = await getTranslations("PostAdForm");
  const normalized = normalizePlate(plate);
  if (!normalized) return { data: null, error: t("plateEnter") };

  const country = VEHICLE_REGISTRY_COUNTRIES.find((c) => c.code === countryCode);
  if (!country) return { data: null, error: t("plateUnknownCountry") };

  if (!country.available) {
    return { data: null, error: t("plateNotSupported", { country: country.name }) };
  }

  if (country.code === "NL") {
    try {
      const result = await lookupVehicleByPlateRdw(normalized);
      if (!result) return { data: null, error: t("plateNotFound", { country: country.name }) };
      return { data: result, error: null };
    } catch {
      return { data: null, error: t("plateRegistryDown") };
    }
  }

  // Every other available country routes through lib/regcheck.ts's generic dispatcher via its
  // regcheckMethod (see vehicle-registries.ts for which SOAP operation each country maps to).
  if (country.regcheckMethod) {
    if (!isRegcheckConfigured()) {
      return { data: null, error: t("plateSettingUp", { country: country.name }) };
    }
    if (!(await allowRegcheckLookup())) return { data: null, error: t("plateRateLimited") };
    try {
      const result = await lookupVehicleByPlateRegcheck(country.regcheckMethod, normalized);
      if (!result) return { data: null, error: t("plateNotFound", { country: country.name }) };
      return { data: result, error: null };
    } catch {
      return { data: null, error: t("plateRegistryDown") };
    }
  }

  return { data: null, error: t("plateNotSupported", { country: country.name }) };
}

// Germany (and any future kbaBased country) has no plate lookup at all -- this takes an HSN/TSN
// document number instead, entered through a distinct input (see plate-lookup.tsx).
export async function searchVehicleByKba(kbaNumber: string, countryCode: string): Promise<PlateLookupResult> {
  const t = await getTranslations("PostAdForm");
  const cleaned = kbaNumber.trim();
  if (!cleaned) return { data: null, error: t("kbaEnter") };

  const country = VEHICLE_REGISTRY_COUNTRIES.find((c) => c.code === countryCode);
  if (!country || !country.kbaBased) return { data: null, error: t("plateUnknownCountry") };

  if (!isRegcheckConfigured()) {
    return { data: null, error: t("plateSettingUp", { country: country.name }) };
  }
  if (!(await allowRegcheckLookup())) return { data: null, error: t("plateRateLimited") };
  try {
    const result = await lookupVehicleGermanyByKba(cleaned);
    if (!result) return { data: null, error: t("kbaNotFound") };
    return { data: result, error: null };
  } catch {
    return { data: null, error: t("plateRegistryDown") };
  }
}
