"use client";

import { useTransition } from "react";
import { relistListing } from "@/app/listings/actions";
import { Button } from "@/components/ui/button";
import { MarkSoldDialog } from "@/components/mark-sold-dialog";
import type { MarkSoldLabels } from "@/lib/mark-sold-labels";

export function MarkSoldButton({ listingId, status, labels }: { listingId: string; status: string; labels: MarkSoldLabels }) {
  const [pending, startTransition] = useTransition();
  const isSold = status === "sold";
  const isExpired = status === "expired";

  if (isSold || isExpired) {
    return (
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => startTransition(() => relistListing(listingId))}
      >
        {pending ? labels.relisting : isSold ? labels.relist : labels.relistRenew}
      </Button>
    );
  }

  return <MarkSoldDialog listingId={listingId} labels={labels} />;
}
