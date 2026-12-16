import Link from "next/link";
import { redirect } from "next/navigation";
import { Receipt, Truck, ShieldCheck } from "lucide-react";
import { getTranslations, getLocale } from "next-intl/server";
import { OrderProtectionActions } from "@/components/order-protection-actions";
import { ORDER_ACTION_LABELS, type OrderActionLabels } from "@/lib/order-action-labels";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getCurrentUserAndProfileForRender } from "@/lib/supabase/profile";
import { formatPrice } from "@/lib/money";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { slugPath } from "@/lib/slug";
import { MarkShippedForm } from "@/components/mark-shipped-form";
import { CreateLabelButton } from "@/components/create-label-button";
import { downloadShippingLabel } from "@/app/my-account/transactions/shipping-label-actions";
import { postnlTrackingUrl } from "@/lib/postnl";

// A seller has this many days from payment (order status "paid") to mark an order shipped -- see
// mark_order_shipped in 20260101006900_shipping_sla_and_price_drop_alerts.sql, which is the
// actual enforcement; this is just the same number for the UI's deadline display.
const SHIP_BY_DAYS = 5;

// Real schema (orders/payments, RLS already in place from 02_marketplace.sql) — rows now come
// from Direct Buy (app/listings/payment-actions.ts + the webhook's order_payment handler). Still
// honestly empty until a real order is actually paid for, same as before.
export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; status?: string }>;
}) {
  const { profile } = await getCurrentUserAndProfileForRender();
  if (!profile) redirect("/login");

  const { tab: rawTab, status: rawStatus } = await searchParams;
  const tab = rawTab === "bought" ? "bought" : "sold";
  const status = rawStatus === "paid" || rawStatus === "refunded" ? rawStatus : "all";

  const supabase = await createClient();
  const query = supabase
    .from("orders")
    .select(
      "id, listing_id, total_minor, subtotal_minor, currency_code, status, created_at, shipping_method, shipping_address, release_due_at, released_at, disputed_at, dispute_reason, resolution, listings(id, title), payments(status, refunded_at, paid_at), shipments(carrier, tracking_number, shipped_at, label_storage_key)",
    )
    .eq(tab === "sold" ? "seller_id" : "buyer_id", profile.id)
    .order("created_at", { ascending: false });

  const { data: orders } = await query;
  // A bought item's ad is "sold", and listing RLS only shows sold ads to their seller, so the
  // buyer's join comes back empty. Titles for the user's own orders are read with the service
  // client instead (only ids from orders this user is a party to, already filtered by RLS above).
  const missingIds = [...new Set((orders ?? []).filter((o) => !o.listings).map((o) => o.listing_id))];
  const { data: hiddenListings } = missingIds.length
    ? await createServiceClient().from("listings").select("id, title").in("id", missingIds)
    : { data: [] as { id: string; title: string }[] };
  const titleById = new Map((hiddenListings ?? []).map((l) => [l.id, l]));
  const now = new Date();
  const t = await getTranslations("Orders");
  const locale = await getLocale();
  const actionLabels = Object.fromEntries(ORDER_ACTION_LABELS.map((k) => [k, t(k)])) as OrderActionLabels;
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" }) : "");

  const filtered = (orders ?? []).filter((o) => {
    if (status === "all") return true;
    const payment = Array.isArray(o.payments) ? o.payments[0] : o.payments;
    if (status === "refunded") return !!payment?.refunded_at;
    if (status === "paid") return !!payment?.paid_at && !payment?.refunded_at;
    return true;
  });

  const tabs = [
    { key: "sold", label: "Sold items" },
    { key: "bought", label: "Bought items" },
  ] as const;
  const filters = [
    { key: "all", label: "All" },
    { key: "paid", label: "Paid" },
    { key: "refunded", label: "Refunded" },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold tracking-tight">Transactions</h1>

      <div className="flex gap-1 border-b">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/my-account/transactions?tab=${t.key}`}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition-colors ${tab === t.key ? "border-primary text-primary-ink" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <div className="flex gap-2">
        {filters.map((f) => (
          <Link
            key={f.key}
            href={`/my-account/transactions?tab=${tab}${f.key === "all" ? "" : `&status=${f.key}`}`}
            className={`rounded-full border px-3 py-1 text-sm transition-colors ${status === f.key ? "border-primary bg-primary/10 font-medium text-primary-ink" : "text-muted-foreground hover:bg-brand-green/10"}`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {filtered.length ? (
        <div className="flex flex-col gap-3">
          {filtered.map((o) => {
            const visibleListing = Array.isArray(o.listings) ? o.listings[0] : o.listings;
            const listing = visibleListing ?? titleById.get(o.listing_id) ?? null;
            const payment = Array.isArray(o.payments) ? o.payments[0] : o.payments;
            const shipment = Array.isArray(o.shipments) ? o.shipments[0] : o.shipments;
            const shipByDate = new Date(new Date(o.created_at).getTime() + SHIP_BY_DAYS * 24 * 60 * 60 * 1000);
            const isOverdue = o.status === "paid" && shipByDate < now;
            const isPostnl = o.shipping_method === "postnl";
            const isPickup = o.shipping_method === "pickup";
            const deliveryPostcode = (o.shipping_address as { postal_code?: string } | null)?.postal_code;

            return (
              <Card key={o.id}>
                <CardContent className="flex flex-col gap-3 py-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      {listing && visibleListing ? (
                        <Link href={`/listings/${slugPath(listing.title, listing.id)}`} className="font-medium hover:underline">
                          {listing.title}
                        </Link>
                      ) : (
                        <p className="font-medium">{listing?.title ?? "Order"}</p>
                      )}
                      <p className="text-sm text-muted-foreground">
                        {formatPrice(o.total_minor, o.currency_code)} · {new Date(o.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <Badge
                      variant={payment?.refunded_at || o.status === "disputed" ? "outline" : o.status === "item_shipped" || o.status === "completed" ? "default" : "secondary"}
                      className="shrink-0"
                    >
                      {payment?.refunded_at || o.status === "refunded"
                        ? t("statusRefunded")
                        : o.status === "completed"
                          ? t("statusCompleted")
                          : o.status === "disputed"
                            ? t("statusDisputed")
                            : o.status === "item_shipped"
                              ? isPickup
                                ? t("statusHandedOver")
                                : t("statusShipped")
                              : o.status === "paid" || o.status === "releasing" || o.status === "refunding"
                                ? t("statusPaid")
                                : t("statusAwaiting")}
                    </Badge>
                  </div>

                  {o.status === "paid" && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed px-3 py-2">
                      <p className={`text-xs ${isOverdue ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                        {tab === "sold"
                          ? isOverdue
                            ? `Overdue — should have ${isPickup ? "been handed over" : "shipped"} by ${shipByDate.toLocaleDateString()}`
                            : isPickup
                              ? `Buyer collects — hand over by ${shipByDate.toLocaleDateString()}`
                              : `Ship${isPostnl ? " with PostNL" : ""} by ${shipByDate.toLocaleDateString()}`
                          : isPickup
                            ? "Arrange the pickup with the seller."
                            : "Waiting for the seller to ship."}
                      </p>
                      {tab === "sold" && (isPostnl ? <CreateLabelButton orderId={o.id} /> : <MarkShippedForm orderId={o.id} />)}
                    </div>
                  )}

                  {(o.status === "item_shipped" || o.status === "disputed" || o.status === "completed") && shipment && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Truck className="size-3.5" />
                      Shipped {shipment.shipped_at && new Date(shipment.shipped_at).toLocaleDateString()}
                      {shipment.carrier && ` · ${shipment.carrier}`}
                      {shipment.tracking_number && ` · ${shipment.tracking_number}`}
                      {shipment.carrier === "PostNL" && shipment.tracking_number && deliveryPostcode && (
                        <a
                          href={postnlTrackingUrl(shipment.tracking_number, deliveryPostcode)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-1 underline hover:text-foreground"
                        >
                          Track parcel
                        </a>
                      )}
                    </p>
                  )}
                  {(o.status === "paid" || o.status === "item_shipped") && (
                    <div className="flex flex-col gap-2 rounded-md border border-[#008200]/30 bg-[#008200]/5 px-3 py-2">
                      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                        <ShieldCheck className="mt-px size-3.5 shrink-0 text-[#008200]" />
                        <span>
                          {tab === "bought"
                            ? o.status === "item_shipped"
                              ? t("heldBuyerShipped", { date: day(o.release_due_at) })
                              : t("heldBuyerPaid")
                            : o.status === "item_shipped"
                              ? t("heldSellerShipped", { date: day(o.release_due_at) })
                              : t("heldSellerPaid")}
                        </span>
                      </p>
                      {tab === "bought" && <OrderProtectionActions orderId={o.id} labels={actionLabels} />}
                    </div>
                  )}
                  {o.status === "disputed" && (
                    <div className="flex flex-col gap-1 rounded-md border border-[#e89818]/40 bg-[#e89818]/10 px-3 py-2 text-xs text-[#8a5700]">
                      <p className="font-medium">{tab === "bought" ? t("disputedBuyer") : t("disputedSeller")}</p>
                      {o.dispute_reason && <p className="wrap-anywhere whitespace-pre-line">“{o.dispute_reason}”</p>}
                    </div>
                  )}
                  {o.status === "completed" && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ShieldCheck className="size-3.5 text-[#008200]" />
                      {tab === "sold"
                        ? t("releasedSeller", { amount: formatPrice(o.subtotal_minor, o.currency_code, locale), date: day(o.released_at) })
                        : t("releasedBuyer", { date: day(o.released_at) })}
                    </p>
                  )}
                  {tab === "sold" && shipment?.label_storage_key && (
                    <form action={downloadShippingLabel.bind(null, o.id)}>
                      <button type="submit" className="text-xs font-medium text-[#008200] underline">
                        Download PostNL label (PDF)
                      </button>
                    </form>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
          <Receipt className="size-10 text-muted-foreground" />
          <p className="font-medium">You don&apos;t have any transactions yet.</p>
        </div>
      )}
    </div>
  );
}
