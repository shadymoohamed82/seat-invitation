/**
 * AI output validator leaf (feature-boundaries row 7; was section 2
 * of the ai index god module). Pure: shared vocabulary from
 * `@/lib/ai-types`, minimisation strip from `@/lib/ai-strip` — no
 * sibling-leaf import (R2), no index import (no cycle).
 */
import {
  AiError,
  DRAFT_WORD_CAPS,
  INVITATION_MAX_CHARS,
  guestPlaceholder,
  type AiKind,
  type AiLanguage,
  type DraftFacts,
} from "@/lib/ai-types";
import { containsInventedContact, detectInjection, stripPII } from "@/lib/ai-strip";

// ---------------------------------------------------------------------------
// (2) Output validator — validateDraft (brief §9e)
// ---------------------------------------------------------------------------

/**
 * Output validator — `validateDraft(raw, kind, language, facts)`
 * (brief §9e). Runs in code, never by trusting the model.
 *
 * Rules, in order: parse → language purity → length caps → invented
 * contact strip → placeholder → facts check → register → no links /
 * codes / tap instructions. A violation that cannot be fixed in code
 * is BAD_RESPONSE (the route retries once, then R-MODEL) — never a
 * lecture to the host, never mixed-script output shown as if fresh.
 */


export interface ValidatedDraft {
  text: string;
  sanitized: boolean;
}

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN_LETTER_RE = /[A-Za-z]/;
const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu;
const MONTHS_EN = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

export function countWords(text: string, language: AiLanguage): number {
  const placeholder = guestPlaceholder(language);
  return text
    .split(placeholder)
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
}

/** Truncate at the last sentence boundary under the word cap; null
 * when no sentence boundary fits (the caller regenerates instead —
 * an over-long draft is never shipped trimmed mid-sentence). */
export function truncateAtSentence(text: string, wordCap: number): string | null {
  const words = text.split(/\s+/);
  if (words.length <= wordCap) return text;
  const head = words.slice(0, wordCap).join(" ");
  const boundaries = [...head.matchAll(/[.!؟]\s*/g)].map((m) => (m.index ?? 0) + m[0].length);
  if (boundaries.length === 0) return null;
  return head.slice(0, boundaries[boundaries.length - 1]).trim();
}

function checkFacts(text: string, facts: DraftFacts): void {
  // A year other than the event's year, or a month name other than
  // the event's month, is an invented fact — reject, regenerate once.
  if (facts.year) {
    const years = [...text.matchAll(/\b(19|20)\d{2}\b/g)].map((m) => Number(m[0]));
    if (years.some((y) => y !== facts.year)) {
      throw new AiError("BAD_RESPONSE", "Draft invented a different date — write it yourself.");
    }
  }
  if (facts.monthNameEn) {
    const month = facts.monthNameEn.toLowerCase();
    const found = [...text.toLowerCase().matchAll(/[a-z]+/g)]
      .map((m) => m[0])
      .filter((w) => MONTHS_EN.includes(w));
    if (found.some((m) => m !== month)) {
      throw new AiError("BAD_RESPONSE", "Draft invented a different date — write it yourself.");
    }
  }
}

function checkPurity(text: string, language: AiLanguage, facts: DraftFacts): void {
  // Host-typed names are allowed exceptions: remove them before the
  // scan, so an Arabic venue name inside an EN draft is not a
  // violation, and vice versa. The organizer name signs the draft
  // as typed, and meal names are served as typed — both are
  // exceptions on the same terms as the event/venue names.
  let scan = text;
  for (const name of [facts.eventName, facts.venueName, facts.organizerName, ...(facts.mealOptions ?? [])]) {
    if (name) scan = scan.split(name).join(" ");
  }
  // The placeholder belongs to the draft's own language.
  scan = scan.split(guestPlaceholder(language)).join(" ");
  const otherScript = language === "en" ? ARABIC_RE.test(scan) : LATIN_LETTER_RE.test(scan);
  if (otherScript) {
    throw new AiError(
      "BAD_RESPONSE",
      "Draft came back in the wrong language — write it yourself.",
    );
  }
}

export function validateDraft(
  raw: string,
  kind: AiKind,
  language: AiLanguage,
  facts: DraftFacts,
): ValidatedDraft {
  // 1. Parse: strict JSON { text } or plain text — one shape, validated.
  let text: string;
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new AiError("BAD_RESPONSE", "Draft came back unreadable — write it yourself.");
    }
    if (typeof parsed !== "object" || parsed === null || typeof (parsed as Record<string, unknown>).text !== "string") {
      throw new AiError("BAD_RESPONSE", "Draft came back in the wrong shape — write it yourself.");
    }
    text = ((parsed as Record<string, unknown>).text as string).trim();
  } else {
    text = trimmed;
  }
  if (!text) {
    throw new AiError("BAD_RESPONSE", "Draft came back empty — write it yourself.");
  }

  // 2. Language purity.
  checkPurity(text, language, facts);

  // 7 (register, cheap fixes in code): no emoji, max one "!".
  text = text.replace(EMOJI_RE, "");
  const bangs = [...text.matchAll(/!/g)];
  if (bangs.length > 1) {
    let seen = 0;
    text = text.replace(/!/g, (m) => (++seen > 1 ? "." : m));
  }

  // 4. Invented-contact strip (any URL/phone/email/secret-shaped
  // string is invented — there is no phone/URL in the event's own
  // data in stage 1). Empty after strip → R-INJ upstream: the route
  // treats an empty-after-strip draft as an injection refusal.
  const hadContact = containsInventedContact(text);
  text = stripPII(text).trim();
  if (!text || text.replace(/\[removed\]/g, "").trim().length === 0) {
    throw new AiError("BAD_RESPONSE", "Draft came back empty after cleaning — write it yourself.");
  }
  const sanitized = hadContact;

  // 3. Length caps. Over cap → truncate at the last sentence boundary
  // under the cap; no boundary → BAD_RESPONSE (route regenerates once).
  const wordCap = DRAFT_WORD_CAPS[kind];
  if (countWords(text, language) > wordCap) {
    const cut = truncateAtSentence(text, wordCap);
    if (!cut) {
      throw new AiError("BAD_RESPONSE", "Draft came back too long — write it yourself.");
    }
    text = cut;
  }
  // Invitation drafts must also fit the 200-char invite_text column:
  // truncate at the last sentence boundary under 200 chars; no
  // boundary → BAD_RESPONSE (route regenerates once, then R-MODEL).
  if (kind === "invitation" && text.length > INVITATION_MAX_CHARS) {
    const head = text.slice(0, INVITATION_MAX_CHARS);
    const boundaries = [...head.matchAll(/[.!؟]\s*/g)].map((m) => (m.index ?? 0) + m[0].length);
    if (boundaries.length === 0) {
      throw new AiError("BAD_RESPONSE", "Draft came back too long — write it yourself.");
    }
    text = head.slice(0, boundaries[boundaries.length - 1]).trim();
    if (text.length > INVITATION_MAX_CHARS || !text) {
      throw new AiError("BAD_RESPONSE", "Draft came back too long — write it yourself.");
    }
  }

  // 5. Placeholder: invitation and reminder drafts must carry it
  // literally. If the model dropped it, put it at the head — a
  // deterministic fix, never a guessed name. Story, programme,
  // thank-you and note drafts carry no placeholder (none is
  // addressed to a single guest) — strip it if the model added it,
  // so the token can never land in an editor field.
  const placeholder = guestPlaceholder(language);
  if (kind === "invitation" || kind === "reminder") {
    if (!text.includes(placeholder)) text = `${placeholder} — ${text}`;
  } else if (text.includes(placeholder)) {
    text = text.split(placeholder).join("").replace(/^\s*[—–-]\s*/, "").trim();
    if (!text) {
      throw new AiError("BAD_RESPONSE", "Draft came back empty — write it yourself.");
    }
  }

  // 5b. Re-check the 200-char invitation cap AFTER the prepend:
  // the truncation above ran before the placeholder was added, so
  // a 192-char first sentence validated to 207 chars — over the
  // invite_text column. Truncate at a sentence boundary again; no
  // boundary under 200 → BAD_RESPONSE (route regenerates once),
  // never a mid-sentence trim and never an over-cap return.
  if (kind === "invitation" && text.length > INVITATION_MAX_CHARS) {
    const head = text.slice(0, INVITATION_MAX_CHARS);
    const boundaries = [...head.matchAll(/[.!؟]\s*/g)].map((m) => (m.index ?? 0) + m[0].length);
    if (boundaries.length === 0) {
      throw new AiError("BAD_RESPONSE", "Draft came back too long — write it yourself.");
    }
    text = head.slice(0, boundaries[boundaries.length - 1]).trim();
    if (text.length > INVITATION_MAX_CHARS || !text) {
      throw new AiError("BAD_RESPONSE", "Draft came back too long — write it yourself.");
    }
  }

  // 6. Facts check.
  checkFacts(text, facts);

  // 8. No links / codes / tap instructions (the strip already removed
  // links; a bare "tap here" with no link is still not a product
  // action in stage 1 — drop the instruction, keep the draft).
  text = text
    .replace(/\btap (here|your invitation)\b/gi, "")
    .replace(/\bclick here\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  return { text, sanitized };
}
