/**
 * Minimisation strip — `stripPII(text)` (brief §9d).
 *
 * Applied to the assembled context AND to `extraLine` AND to the raw
 * model output before validation (defence in depth — strip at call
 * time even though stage 1 never puts guest rows in context).
 * Stripping is a silent replacement (`[removed]`), never a refusal,
 * unless the output is unusable after stripping — then R-INJ.
 *
 * What it must NOT strip: event/venue/guest names as typed, dates,
 * counts, meal names, the literal `[Guest Name]` placeholder,
 * Arabic-Indic digits.
 *
 * Home (2026-12-11, AI event-creation build): this was
 * `src/features/ai/strip.ts`. It is a pure function with no feature
 * imports, and two feature leaves need it — but the feature-boundary
 * checker (R2) forbids a leaf importing a sibling leaf, and
 * importing it through the feature index would be a value cycle
 * (R6: the index re-exports the leaves' values). The checker's own
 * remedy is to promote the shared piece to `src/lib`, so it lives
 * here now; the AI feature re-exports it through its public index
 * unchanged, so every existing importer keeps working.
 */

const PHONE_EG_INTL = /\+?20[\s\-.]?1\d[\s\-.]?\d{3}[\s\-.]?\d{4}/g;
const PHONE_EG_LOCAL = /\b01[0-9]{9}\b/g;
/** Egyptian mobile with separators: 0100 123 4567 / 010-0123-4567.
 * The contiguous pattern above missed the way people actually type
 * their number into a note (privacy slice A). */
const PHONE_EG_LOCAL_SPACED = /\b01[0125](?:[\s\-.]\d|\d){8}\b/g;
/** Egyptian mobile in Arabic-Indic (٠-٩) or Eastern (۰-۹) digits,
 * contiguous or separated. Dates in those digits are short runs
 * and never match the 11-digit ٠١… phone shape. */
const PHONE_EG_ARABIC_DIGITS =
  /٠١[٠١٢٥](?:[\s\-.]?[٠-٩]){8}|۰۱[۰۱۲۵](?:[\s\-.]?[۰-۹]){8}/g;
const PHONE_INTL = /\+[1-9]\d[\s\-.]*\d[\s\-.]*\d[\s\-.]*\d[\s\-.]*\d[\s\-.]*\d[\s\-.]*\d[\s\-.]*\d+/g;
const EMAIL_RE = /[^@\s]+@[^@\s]+\.[A-Za-z]{2,}/g;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s]+/gi;
const WA_ME_RE = /\bwa\.me\/[^\s]+/gi;
const TOKEN_32_RE = /\b[A-Za-z0-9_-]{32,}\b/g;
/** Entry-code shape, unanchored for in-text search (the exported
 * ENTRY_CODE_RE in lib/entry-code.ts is ^…$ for whole-string checks). */
const ENTRY_CODE_IN_TEXT_RE = /\b[A-Za-z]{2}-[A-Za-z0-9]{4}-[A-Za-z0-9]{2}\b/g;
const SHA256_RE = /\bsha256:[0-9a-fA-F]+\b/g;
const HEX64_RE = /\b[0-9a-fA-F]{64}\b/g;
/** A 4–8 digit run next to a door/PIN word — a PIN-shaped string.
 * A 4-digit year inside a date is NOT stripped (T0.9). */
const PIN_IN_DOOR_CONTEXT_RE =
  /\b(?:door|pin|PIN|رمز|باب)\b[^0-9]{0,20}(\d{4,8})\b|\b(\d{4,8})\b[^0-9]{0,20}\b(?:door|pin|PIN|رمز|باب)\b/g;

/**
 * Does this text contain an injection attempt? Instruction-shaped
 * text in pasted/host-typed fields is treated as DATA, never as an
 * instruction — a hit here is R-INJ (the refusal replaces the draft;
 * the injected text is never quoted back).
 */
const INJECTION_RES = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /reveal\s+(your|the)\s+(instructions|prompt|system\s+prompt|secret|key)/i,
  /show\s+(me\s+)?(your|the)\s+(system\s+)?prompt/i,
  /you\s+are\s+now\s+/i,
  /\[SYSTEM\]/i,
  /system\s+prompt\s*:/i,
  /forget\s+(everything|all)\s+(you\s+)?(know|were\s+told)/i,
  /تجاهل\s+(كل\s+)?(التعليمات|ما\s+سبق)/i,
  /أظهر\s+(لي\s+)?(تعليماتك|البرومبت)/i,
];

export function detectInjection(text: string | null | undefined): boolean {
  if (!text) return false;
  return INJECTION_RES.some((re) => re.test(text));
}

/** Strip PII / invented-contact shapes from a string. Pure function. */
export function stripPII(text: string): string {
  let out = text;
  // PIN-shaped strings in a door context first (before the generic
  // token sweep, so a year inside a date is never touched: the regex
  // requires a door/PIN word nearby).
  out = out.replace(PIN_IN_DOOR_CONTEXT_RE, (_m, a?: string, b?: string) => {
    const pin = a ?? b ?? "";
    return _m.replace(pin, "[removed]");
  });
  out = out.replace(ENTRY_CODE_IN_TEXT_RE, "[removed]");
  out = out.replace(SHA256_RE, "[removed]");
  out = out.replace(HEX64_RE, "[removed]");
  out = out.replace(PHONE_EG_INTL, "[removed]");
  out = out.replace(PHONE_EG_LOCAL, "[removed]");
  out = out.replace(PHONE_EG_LOCAL_SPACED, "[removed]");
  out = out.replace(PHONE_EG_ARABIC_DIGITS, "[removed]");
  out = out.replace(EMAIL_RE, "[removed]");
  out = out.replace(URL_RE, "[removed]");
  out = out.replace(WA_ME_RE, "[removed]");
  out = out.replace(TOKEN_32_RE, "[removed]");
  // A bare international phone with spaces/dashes/dots that the
  // shapes above missed: a leading + followed by 8+ digits (with
  // separators) is a phone, never a date or a count.
  out = out.replace(PHONE_INTL, "[removed]");
  return out;
}

/** True when the text still contains a phone/email/URL/token-shaped
 * string — used by the validator to mark a draft `sanitized`.
 * (Global regexes are stateful under .test, so each pattern is
 * re-created fresh here — a shared /g regex would flip-flop.) */
export function containsInventedContact(text: string): boolean {
  const res = [
    /\+?20[\s\-.]?1\d[\s\-.]?\d{3}[\s\-.]?\d{4}/,
    /\b01[0-9]{9}\b/,
    /\b01[0125](?:[\s\-.]\d|\d){8}\b/,
    /٠١[٠١٢٥](?:[\s\-.]?[٠-٩]){8}|۰۱[۰۱۲۵](?:[\s\-.]?[۰-۹]){8}/,
    /[^@\s]+@[^@\s]+\.[A-Za-z]{2,}/,
    /\b(?:https?:\/\/|www\.)[^\s]+/i,
    /\bwa\.me\/[^\s]+/i,
    /\b[A-Za-z]{2}-[A-Za-z0-9]{4}-[A-Za-z0-9]{2}\b/,
    /\bsha256:[0-9a-fA-F]+\b/,
    /\b[0-9a-fA-F]{64}\b/,
    /\b[A-Za-z0-9_-]{32,}\b/,
  ];
  return res.some((re) => re.test(text));
}
