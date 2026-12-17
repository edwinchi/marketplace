"use client";

import { useState, useTransition } from "react";
import { Store, Globe } from "lucide-react";
import { markListingSold, type SoldWhere } from "@/app/listings/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import type { MarkSoldLabels } from "@/lib/mark-sold-labels";

// "Mark as sold" asks where the item sold: on MarketitNow or somewhere else. That answer feeds
// the seller's public "sold on MarketitNow" count (closed_reason, 20260101011200).
export function MarkSoldDialog({
  listingId,
  labels,
  size,
}: {
  listingId: string;
  labels: MarkSoldLabels;
  size?: "sm" | "default";
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const choose = (where: SoldWhere) =>
    startTransition(async () => {
      await markListingSold(listingId, where);
      setOpen(false);
    });

  return (
    <Dialog open={open} onOpenChange={(v) => !pending && setOpen(v)}>
      <DialogTrigger render={<Button variant="outline" size={size}>{labels.button}</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{labels.body}</DialogDescription>
        </DialogHeader>
        <div className="mt-3 grid gap-2">
          <Button type="button" disabled={pending} onClick={() => choose("here")} className="justify-start gap-2">
            <Store className="size-4" />
            {pending ? labels.saving : labels.here}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => choose("elsewhere")} className="justify-start gap-2">
            <Globe className="size-4" />
            {labels.elsewhere}
          </Button>
        </div>
        <div className="mt-2 flex justify-end">
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            {labels.cancel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
