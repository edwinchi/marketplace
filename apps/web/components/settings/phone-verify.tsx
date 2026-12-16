"use client";

import { useActionState } from "react";
import { BadgeCheck } from "lucide-react";
import { sendVerificationCode, confirmVerificationCode, type PhoneVerifyState } from "@/app/settings/phone/verify-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type PhoneVerifyLabels = {
  verified: string; intro: string; send: string; sending: string; sentTo: string; codeLabel: string; confirm: string;
  checking: string; resend: string; errLimit: string; errFormat: string; errSend: string; errCode: string; errUnavailable: string;
};

// Send a code to the saved number, then type it in. Labels come from the server page.
export function PhoneVerify({ verified, labels }: { verified: boolean; labels: PhoneVerifyLabels }) {
  const [sendState, sendAction, sending] = useActionState(sendVerificationCode, { step: verified ? "verified" : "idle", error: null } as PhoneVerifyState);
  const [checkState, checkAction, checking] = useActionState(confirmVerificationCode, { step: "sent", error: null } as PhoneVerifyState);
  const errorText = (e: PhoneVerifyState["error"]) =>
    e && { limit: labels.errLimit, format: labels.errFormat, send: labels.errSend, code: labels.errCode, unavailable: labels.errUnavailable }[e];

  if (verified || sendState.step === "verified" || checkState.step === "verified") {
    return (
      <p className="flex items-center gap-1.5 text-sm font-medium text-[#166b3a]">
        <BadgeCheck className="size-4" /> {labels.verified}
      </p>
    );
  }

  if (sendState.step === "sent") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{labels.sentTo}</p>
        <form action={checkAction} className="flex flex-col gap-2">
          <Label htmlFor="phone_code">{labels.codeLabel}</Label>
          <div className="flex gap-2">
            <Input id="phone_code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={10} className="h-11 max-w-40 tracking-widest" />
            <Button type="submit" className="h-11" disabled={checking}>{checking ? labels.checking : labels.confirm}</Button>
          </div>
          {checkState.error && <p className="text-sm text-destructive">{errorText(checkState.error)}</p>}
        </form>
        <form action={sendAction}>
          <button type="submit" disabled={sending} className="text-xs text-muted-foreground underline underline-offset-2">{labels.resend}</button>
        </form>
      </div>
    );
  }

  return (
    <form action={sendAction} className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">{labels.intro}</p>
      <Button type="submit" variant="outline" className="h-11 w-full" disabled={sending}>{sending ? labels.sending : labels.send}</Button>
      {sendState.error && <p className="text-sm text-destructive">{errorText(sendState.error)}</p>}
    </form>
  );
}
