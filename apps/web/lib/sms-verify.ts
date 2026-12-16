// Phone number check by SMS code, via Twilio Verify (it generates, sends and checks the codes
// itself, so no codes are stored here). Inert until these three are set in the environment:
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID
// Until then the "Verify my number" option simply doesn't show.

const API = "https://verify.twilio.com/v2/Services";

function config() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const service = process.env.TWILIO_VERIFY_SERVICE_SID;
  return sid && token && service ? { sid, token, service } : null;
}

export function isPhoneVerificationConfigured(): boolean {
  return config() !== null;
}

// "+234 803 000 0000" / "00234 803..." -> "+2348030000000"; null if it isn't a full
// international number (a code can only be sent to a number with its country code).
export function toE164(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else {
    return null;
  }
  return digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0") ? `+${digits}` : null;
}

async function call(path: string, body: Record<string, string>) {
  const c = config();
  if (!c) throw new Error("SMS verification is not configured");
  const res = await fetch(`${API}/${c.service}/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${c.sid}:${c.token}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { status?: string; code?: number; message?: string };
  return { ok: res.ok, status: json.status, error: res.ok ? null : `${res.status} ${json.code ?? ""} ${json.message ?? ""}`.trim() };
}

export async function sendPhoneCode(e164: string, locale: string): Promise<boolean> {
  const r = await call("Verifications", { To: e164, Channel: "sms", Locale: locale });
  if (!r.ok) console.error("Sending a phone verification code failed:", r.error);
  return r.ok;
}

// True only when the provider approves this code for this number.
export async function checkPhoneCode(e164: string, code: string): Promise<boolean> {
  const r = await call("VerificationCheck", { To: e164, Code: code });
  if (!r.ok && !/404/.test(r.error ?? "")) console.error("Checking a phone verification code failed:", r.error);
  return r.ok && r.status === "approved";
}
