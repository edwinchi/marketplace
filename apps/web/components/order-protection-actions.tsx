"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { confirmOrderReceived, reportOrderProblem, type OrderActionState } from "@/app/my-account/transactions/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { OrderActionLabels } from "@/lib/order-action-labels";

// Buyer controls for a protected-payment order: confirm receipt (pays the seller) or report a
// problem (holds the money until MarketitNow settles it). See lib/protected-payment.ts.
export function OrderProtectionActions({ orderId, labels }: { orderId: string; labels: OrderActionLabels }) {
  const t = (key: keyof OrderActionLabels) => labels[key];
  const [mode, setMode] = useState<"idle" | "confirm" | "report">("idle");
  const [confirmState, confirmAction, confirming] = useActionState(confirmOrderReceived, { error: null } as OrderActionState);
  const [reportState, reportAction, reporting] = useActionState(reportOrderProblem, { error: null } as OrderActionState);

  if (confirmState.success) return <p className="text-sm text-[#008200]">{t("confirmedDone")}</p>;
  if (reportState.success) return <p className="text-sm text-muted-foreground">{t("reportedDone")}</p>;

  if (mode === "confirm") {
    return (
      <form action={confirmAction} className="flex flex-col gap-2">
        <input type="hidden" name="order_id" value={orderId} />
        <p className="text-sm">{t("confirmQuestion")}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={confirming}>
            {confirming ? t("working") : t("confirmYes")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode("idle")}>
            {t("cancel")}
          </Button>
        </div>
        {confirmState.error && <p className="text-sm text-destructive">{t("actionFailed")}</p>}
      </form>
    );
  }

  if (mode === "report") {
    return (
      <form action={reportAction} className="flex flex-col gap-2">
        <input type="hidden" name="order_id" value={orderId} />
        <label htmlFor={`reason-${orderId}`} className="text-sm font-medium">
          {t("reportLabel")}
        </label>
        <Textarea id={`reason-${orderId}`} name="reason" required minLength={10} maxLength={1000} rows={3} placeholder={t("reportPlaceholder")} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" variant="destructive" disabled={reporting}>
            {reporting ? t("working") : t("reportSend")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode("idle")}>
            {t("cancel")}
          </Button>
        </div>
        {reportState.error && <p className="text-sm text-destructive">{reportState.error === "too_short" ? t("reportTooShort") : t("actionFailed")}</p>}
      </form>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" className="gap-1.5" onClick={() => setMode("confirm")}>
        <CheckCircle2 className="size-3.5" /> {t("confirmButton")}
      </Button>
      <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => setMode("report")}>
        <AlertTriangle className="size-3.5" /> {t("reportButton")}
      </Button>
    </div>
  );
}
