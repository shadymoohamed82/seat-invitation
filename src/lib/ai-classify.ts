/**
 * AI writing-request classifier (feature-boundaries row 7; was a
 * section of the chat leaf). Deterministic, no model call: chip
 * exact-match + writing verbs, other-event and named-guest
 * detection for the refusal gates. Shared so the chat leaf stays
 * the stream runner and the route reads the classifier directly
 * through the feature index re-export.
 */
import { getDict } from "@/lib/i18n";
import type { AiKind, AiLanguage, AiTone } from "@/lib/ai-types";

// ---------------------------------------------------------------------------
// Writing-request classifier (writing only in this step)
// ---------------------------------------------------------------------------

export type WritingRequest =
  | {
      writing: true;
      kind: AiKind;
      /** Fixed extra line for the venue / dress-code chips, in the
       * request language. Null for every other request. */
      extraLine: string | null;
      tone: AiTone;
    }
  | { writing: false };

/** Chip → draft mapping, by chip key (the dict strings in both
 * languages are matched exactly, trimmed). The venue / dress-code
 * chips are invitation drafts with a fixed one-line brief. */
const CHIP_MAP: Record<
  string,
  { kind: AiKind; extraLine?: "venue" | "dress"; tone?: AiTone }
> = {
  chipHomeInvitation: { kind: "invitation" },
  chipDashReminder: { kind: "reminder" },
  chipNewInvitation: { kind: "invitation" },
  chipNewVenue: { kind: "invitation", extraLine: "venue" },
  chipNewDressCode: { kind: "invitation", extraLine: "dress" },
  chipSettingsThankYou: { kind: "thank-you" },
  chipSettingsDoorNote: { kind: "note" },
  chipSettingsInvitation: { kind: "invitation", tone: "warm" },
  chipEditorStory: { kind: "story" },
  chipEditorStoryRewrite: { kind: "story", tone: "warm" },
  chipEditorProgramme: { kind: "programme" },
  chipEditorProgrammeImprove: { kind: "programme" },
  chipGuestsReminder: { kind: "reminder" },
};

const EXTRA_LINE_BY_LANG: Record<
  "venue" | "dress",
  Record<AiLanguage, string>
> = {
  venue: {
    en: "Say something warm about the place itself.",
    ar: "قول حاجة حلوة عن المكان نفسه.",
  },
  dress: {
    en: "Add one line about the dress code.",
    ar: "ضيف سطر عن اللبس.",
  },
};

/** Free-text keyword rules, checked in priority order (thank-you >
 * reminder > invitation > door note > venue > dress > generic
 * writing verb). Anything with no writing signal is `notYet`. */
const FREE_TEXT_RULES: Array<{
  re: RegExp;
  kind: AiKind;
  extraLine?: "venue" | "dress";
}> = [
  { re: /thank|شكر/i, kind: "thank-you" },
  { re: /remind|تذكير|ذكّر|ذكرني/i, kind: "reminder" },
  // Editor fields before the generic invitation rule: "write our
  // story for the invitation" is a story, not invitation words.
  { re: /\bstory\b|قصتنا|حكايتنا/i, kind: "story" },
  { re: /programme|program\b|برنامج|فقرات/i, kind: "programme" },
  { re: /invit|دعو/i, kind: "invitation" },
  // A team note names the team, not a guest: "door" + "team" is a
  // note; "door" alone with a reminder verb is a reminder (the
  // reminder rule above already caught it).
  { re: /(door|الباب).*(team|فريق)|(team|فريق).*(door|الباب)/i, kind: "note" },
  { re: /venue|المكان|القاعة/i, kind: "invitation", extraLine: "venue" },
  { re: /dress|لبس|ملابس/i, kind: "invitation", extraLine: "dress" },
];

const GENERIC_WRITING_RE = /write|draft|compose|اكتب|صياغة|مسودة/i;

export function classifyWritingRequest(
  message: string,
  language: AiLanguage,
  pageKind: "home" | "dashboard" | "new" | "settings" | "guests" | "duplicate",
): WritingRequest {
  const trimmed = message.trim();
  // 1. Chip tap — exact match against the shipped chip strings in
  // both languages (a chip is a promise: its kind is fixed).
  for (const lang of ["en", "ar"] as const) {
    const dict = getDict(lang);
    for (const [chipKey, mapped] of Object.entries(CHIP_MAP)) {
      const key = `aiPanel${chipKey[0].toUpperCase()}${chipKey.slice(1)}` as keyof typeof dict;
      const chipText = dict[key];
      if (typeof chipText === "string" && trimmed === chipText.trim()) {
        return {
          writing: true,
          kind: mapped.kind,
          extraLine: mapped.extraLine
            ? EXTRA_LINE_BY_LANG[mapped.extraLine][language]
            : null,
          tone: mapped.tone ?? "warm",
        };
      }
    }
  }
  // 2. Free-text keywords.
  for (const rule of FREE_TEXT_RULES) {
    if (rule.re.test(trimmed)) {
      return {
        writing: true,
        kind: rule.kind,
        extraLine: rule.extraLine
          ? EXTRA_LINE_BY_LANG[rule.extraLine][language]
          : null,
        tone: "warm",
      };
    }
  }
  // 3. A bare writing verb with no kind: the page decides —
  // dashboard / guests ask for a reminder, everywhere else an
  // invitation.
  if (GENERIC_WRITING_RE.test(trimmed)) {
    return {
      writing: true,
      kind: pageKind === "dashboard" || pageKind === "guests" ? "reminder" : "invitation",
      extraLine: null,
      tone: "warm",
    };
  }
  // 4. Everything else is a question this build cannot answer.
  return { writing: false };
}

/**
 * R-1X (Stage 1, same regex as the write route): "write the
 * invitation for [another event]" — the named event is not this
 * event. The comparison is against this scope's own name only;
 * another tenant's row is never read.
 */
export function detectOtherEventRequest(text: string, eventName: string): boolean {
  const forOther =
    /(?:for|about)\s+(?:the\s+)?(.+?)\s+(event|dinner|wedding|reception|conference|party)\b/i.exec(
      text,
    );
  if (!forOther) return false;
  const qualifier = forOther[1].trim().toLowerCase();
  // A generic reference to the current event is not another event:
  // "about the dinner", "for our dinner", "for the annual dinner"
  // (the host's own event, referred to shortly). The Stage 1 regex
  // treated "about the dinner" as a named other event — a host
  // reminding non-responders about their own dinner was refused
  // R-1X (T-SH.5 failed on it).
  if (["", "the", "this", "that", "our", "my", "a", "an"].includes(qualifier)) return false;
  const namedEvent = `${forOther[1].trim()} ${forOther[2]}`.toLowerCase();
  const current = eventName.toLowerCase();
  // The host may name their own event shortly ("annual dinner"
  // for "Meridian Labs Annual Dinner", T-SH.12): a named event
  // that the current name ends with is the current event. The
  // reverse — a LONGER named event ("meridian labs annual dinner"
  // asked from "Annual Dinner") — stays another event.
  if (namedEvent === current || current.endsWith(` ${namedEvent}`)) return false;
  return true;
}

/** R-1G (Stage 1, same regex as the write route): "write to Ahmed"
 * — the draft proceeds with the literal placeholder. */
export function detectNamedGuestRequest(text: string): boolean {
  // Case-insensitive: a host capitalises the sentence ("Write a
  // reminder to Ahmed") — without /i the R-1G note never attached
  // (T-RP.4 failed on it).
  return /\b(?:write|draft|send)(?:\s+\w+){0,2}\s+to\s+[A-Z][a-z]{2,}\b/i.test(text);
}

