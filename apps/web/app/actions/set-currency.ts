"use server";

import { cookies } from "next/headers";
import { SUPPORTED_CURRENCIES, DISPLAY_CURRENCY_COOKIE } from "@/lib/money";

export async function setDisplayCurrency(currency: string) {
  const cookieStore = await cookies();
  // "Listed price" is stored as an explicit choice: deleting the cookie would fall back to the
  // visitor's country currency (lib/display-currency.ts), so "Listed price" could never stick.
  if (currency === "native") {
    cookieStore.set(DISPLAY_CURRENCY_COOKIE, "native", { path: "/", maxAge: 60 * 60 * 24 * 365 });
    return;
  }
  if (!SUPPORTED_CURRENCIES.includes(currency as (typeof SUPPORTED_CURRENCIES)[number])) return;
  cookieStore.set(DISPLAY_CURRENCY_COOKIE, currency, { path: "/", maxAge: 60 * 60 * 24 * 365 });
}
