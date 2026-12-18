import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { pickClientMessages, type ROUTE_CLIENT_NAMESPACES } from "@/lib/client-messages";

type RouteNamespace = (typeof ROUTE_CLIENT_NAMESPACES)[keyof typeof ROUTE_CLIENT_NAMESPACES][number];

// The edit-listing form stays English (owner's choice), but it shares fields with the translated
// post-ad form (price type, plans, characteristics, description toolbar). This gives everything
// inside it the English texts, so the page never mixes languages.
export async function EnglishFormMessages({ namespaces, children }: { namespaces: readonly RouteNamespace[]; children: ReactNode }) {
  const messages = pickClientMessages(await getMessages({ locale: "en" }), namespaces);
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
