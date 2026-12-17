# AI roadmap: Gemini for speed, trust and easier search

Planned 2026-12-17. To build after the trust items (protected payment, verified sellers, close with
a reason, replies to feedback, scam protection).

The idea: don't try to outspend big classifieds sites on marketing. Win on speed, trust and ease of
use, with AI inside the listing, moderation, search and chat flows.

**About half of this already exists.** Gemini is already one of our AI providers
(`gemini-flash-lite-latest` in `lib/ai-providers.ts`, key `GOOGLE_AI_API_KEY`, set in production),
next to Groq and OpenRouter, with automatic fallback between them. So this plan is mostly about the
gaps, not about starting from zero.

## Ground rules (they apply to every phase)

1. **Never invent numbers.** The price suggestion is deliberately computed from real active ads
   (`app/listings/price-suggestion-action.ts`), not asked of an AI model. AI may explain or label a
   real range, never make one up.
2. **AI flags; people decide.** Nothing an AI model says should reject a seller's ad or ban an
   account on its own. It can hold an ad for review, put it in the admin queue, or show a warning.
3. **Private messages stay private by default.** Sending chat text to Google is a privacy decision,
   not just a technical one. See phase 4.
4. **Fail open, show nothing.** When a model is down or out of quota, the feature quietly steps
   aside, as all AI features do today.
5. **Free tier vs paid tier.** On Google's free tier, Google may use the content to improve its
   products. That's fine for public ad text and photos, but not for private messages or personal
   data. Phase 4 needs the paid tier, and the privacy page needs a line about it.

## Phase 1: Snap-to-list (sellers list in seconds)

**Already built:** photo analysis (`app/listings/new/analyze-photo-action.ts`). From a photo it
writes a title and description in the seller's language, picks the category
(`lib/ai-category-pick.ts`), fills in details it can see such as brand and colour
(`lib/ai-attribute-guess.ts`), and records what the AI wrote (`listing_ai_metadata`). The price range
comes from real ads. The post-ad funnel (`lib/post-ad-funnel.ts`) measures where sellers drop off.

**Gaps to build:**
- **One tap, everything filled.** Photo analysis and the real-data price range run as two
  separate steps. Run them together, so after the photo the form is fully filled: title,
  description, category, details and "similar ads sell for X–Y in your country".
- **Two to three photos instead of one,** so the model sees the label, the back or the damage.
- **Gemini's native structured output** (`responseSchema` on the Gemini API) instead of asking for
  JSON in the prompt and parsing it. That means fewer broken answers and fewer retries. The draft
  schema is below.
- **Visible condition:** "new / used – like new / used – visible wear", only when it's visible, plus
  a short note of what was seen ("scratch on the back") that the seller confirms.
- **Rethink the 5-free-uses limit.** Gemini Flash-Lite is cheap; if this is the selling point, it
  should be free for every seller, with a rate limit against abuse instead.
- **Measure it:** time from first photo to published ad, before and after, from the post-ad funnel.

Draft response schema (Gemini `responseSchema`):

```json
{
  "type": "object",
  "properties": {
    "title": { "type": "string", "description": "Max 70 characters, in the seller's language. Brand + model + key spec. No emojis, no ALL CAPS." },
    "description": { "type": "string", "description": "3-6 short sentences, in the seller's language. Only what is visible or written on the item." },
    "brand": { "type": "string", "nullable": true },
    "model": { "type": "string", "nullable": true },
    "color": { "type": "string", "nullable": true },
    "condition": { "type": "string", "enum": ["new", "used_like_new", "used_good", "used_visible_wear", "unknown"] },
    "conditionNotes": { "type": "string", "description": "What was seen, e.g. 'small scratch on the back'. Empty if nothing." },
    "categoryPath": { "type": "array", "items": { "type": "string" }, "description": "Chosen ONLY from the category list given in the prompt." },
    "isStockPhoto": { "type": "boolean", "description": "True if this looks like a manufacturer or shop photo, not a real photo of the item." },
    "confidence": { "type": "number", "description": "0-1: how sure the model is about the item's identity." }
  },
  "required": ["title", "description", "condition", "categoryPath", "isStockPhoto", "confidence"]
}
```

No price in the schema, on purpose: the price comes from real ads (ground rule 1).

## Phase 2: Checks before an ad goes live (trust)

**Already built:** a text check on every new ad (`lib/content-moderation.ts`) for banned items and
scam wording, such as paying outside the platform or "must sell today" pricing. It never blocks;
it flags for review. Ad reports (`reports` table, "Report" on each ad). Scam protection (item 5):
ads pause automatically after 3 reports in 7 days.

**Gaps to build** (several need no AI at all, which is cheaper and more reliable):
- **Price far below normal:** compare the price with the real range of the same category and
  currency (the same data as the price suggestion). For example, below 30% of the median → hold
  for review. This is a database query, not an AI model.
- **Reused or stolen photos:** store a perceptual hash of every photo, and flag a new ad whose photo
  matches another seller's ad. No AI needed.
- **Stock photos and photo/text mismatch:** the `isStockPhoto` field from phase 1, and a check that
  the photo matches the title ("photo shows a laptop, title says iPhone").
- **Contact and payment tricks in the text:** extend the existing check with phone numbers,
  WhatsApp links, crypto wallets and gift cards in the description. Mostly simple pattern rules,
  with AI only for the unclear cases.
- **Location signal, not a block:** compare the visitor's country (Vercel's `x-vercel-ip-country`)
  with the ad's country. People living abroad legitimately sell back home, so this only adds weight
  to other signals and never blocks on its own.
- **Admin review queue:** one list of held ads with the reason ("price 12% of normal", "photo also
  used in ad X"), with Approve / Remove.

## Phase 3: Search in plain language, across languages

**Already built:** keyword search, plus related results from multilingual embeddings (`bge-m3`
through OpenRouter, `lib/embeddings.ts`, `match_listings_by_embedding`). Similar ads use them too.
New ads are translated automatically for visitors in other languages
(`lib/listing-auto-translate.ts`).

**Gaps to build:**
- **Turning a question into filters:** "cheap phone good battery for delivery work under 80k Lagos"
  → category Phones, max price 80,000 NGN, city Lagos, plus the words "battery". Gemini Flash-Lite
  with a small schema (category, priceMax, priceMin, city, condition, keywords). The filters are
  shown as chips the buyer can remove, so the AI never hides results silently.
- **Pidgin and mixed language:** test real Pidgin, French and Dutch queries against the current
  embeddings before switching models. bge-m3 is already multilingual, and switching to Gemini
  embeddings would mean re-embedding every ad, so only switch if tests show it's clearly better.
- **Chat translation:** a "Translate" button per message, for a buyer in Lagos and a seller in
  Zwolle. Only when someone clicks it, and only that message (see ground rule 3).

## Phase 4: Safety tips and quick replies in chat

**Already built:** a link to the safety page in messages.

**Gaps to build:**
- **Safety tips without AI first:** detect "deposit", "advance payment", "Western Union", "gift
  card", "crypto", "send money first" (in en, fr, nl, ar, Pidgin) in a message, and show a tip
  under it: "Never send a deposit before you've seen the item. Use protected payment." This runs
  in the app, costs nothing, and sends no private message anywhere.
- **AI tips only after a privacy decision:** if we later want AI to read chats for scams, that
  needs Google's paid tier, a line on the privacy page, and ideally a setting to turn it off.
- **Quick replies:** start with fixed one-tap answers that use the ad's details ("Yes, still
  available in {city}. When can you come?"). Add AI-written ones only if the fixed ones get used.

## Order and size

| Phase | What | AI needed? | Size |
|---|---|---|---|
| 1 | Photo + price in one step, 2-3 photos, structured output, free for all | Gemini Flash-Lite (vision) | medium |
| 2a | Price far below normal, reused photos, contact/payment patterns, review queue | No | medium |
| 2b | Stock photo and photo/text mismatch | Gemini (vision), part of phase 1 | small |
| 3 | Question → filters, Pidgin test, Translate button in chat | Gemini Flash-Lite | medium |
| 4 | Safety tips (rules), fixed quick replies | No | small |
| 4b | AI chat tips | Gemini paid tier + privacy update | later, after a decision |

## Open questions for the owner

- Should photo analysis become free for everyone (no 5-use limit)?
- Are you OK moving AI calls for private data (chat) to Google's paid tier?
- What should happen to ads with a price far below normal: hold for review before they go live,
  or publish with a warning to buyers?
