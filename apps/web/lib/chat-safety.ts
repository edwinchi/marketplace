// Safety tips in chat (AI roadmap phase 4, docs/AI-ROADMAP.md). Plain pattern rules, no AI: the
// message text never leaves the site. A tip shows under an incoming message that matches one of
// the classic scam moves, for the person receiving it. Languages: English, Pidgin, French, Dutch,
// Arabic and Chinese.

export type SafetyTip = "deposit" | "transfer" | "code" | "link";

const RULES: { tip: SafetyTip; patterns: RegExp[] }[] = [
  {
    // Someone asking for one-time codes is taking over an account (WhatsApp, bank, email).
    tip: "code",
    patterns: [
      /\b(verification|security|confirmation|sms|whatsapp)\s+code\b/i,
      /\b(send|give|forward|share|tell)\s+(me\s+)?(the|that|your|di|dat)\s+code\b/i,
      /\bcode\s+(i|we|they|wey)\s+(just\s+)?(sent|send)\b/i,
      /\b(otp|one[- ]time (pass)?code)\b/i,
      /\bcode de (vérification|confirmation)\b|\b(envoie|envoyez|donne|donnez)[- ]moi le code\b/i,
      /\b(verificatie|bevestigings|sms)code\b|\bstuur (me )?de code\b/i,
      /رمز (التحقق|التأكيد)|أرسل (لي )?الرمز/,
      /验证码/,
    ],
  },
  {
    // Money that can't be got back: transfer services, gift cards, crypto.
    tip: "transfer",
    patterns: [
      /\b(western union|moneygram|world ?remit|wire transfer|money transfer)\b/i,
      /\b(gift ?cards?|itunes|steam card|google play card|amazon card|carte[s]? cadeau|cadeaukaart(en)?)\b/i,
      /\b(bitcoin|btc|usdt|tether|crypto(currency)?|ethereum|binance)\b/i,
      /بطاقة هدايا|ويسترن يونيون|عملة رقمية|بيتكوين/,
      /礼品卡|比特币|加密货币|西联/,
    ],
  },
  {
    // Paying before seeing the item.
    tip: "deposit",
    patterns: [
      /\b(deposit|down ?payment|advance payment|pay (me )?(first|before|upfront|in advance))\b/i,
      /\b(send|transfer)\s+(the\s+)?(money|payment|am)\s+(first|before)\b/i,
      /\bmake (you|una) pay first\b|\bpay (am|me) first\b/i,
      /\b(acompte|paiement d'avance|payer d'abord|payez d'abord|avance de paiement)\b/i,
      /\b(aanbetaling|vooruitbetal(en|ing)|eerst betalen|betaal eerst)\b/i,
      /عربون|دفعة مقدمة|ادفع أولا|الدفع مقدما/,
      /定金|预付|先付款|先打款/,
    ],
  },
  {
    // A link to "pay" or "verify": the classic fake-payment page.
    tip: "link",
    patterns: [/https?:\/\/\S*(pay|bank|secure|verify|verif|login|wallet|refund|delivery)\S*/i],
  },
];

export function safetyTipFor(text: string | null | undefined): SafetyTip | null {
  if (!text) return null;
  for (const rule of RULES) if (rule.patterns.some((p) => p.test(text))) return rule.tip;
  return null;
}
