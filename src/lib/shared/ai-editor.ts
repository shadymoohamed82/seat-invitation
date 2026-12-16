/**
 * AI in the editor + settings (Slice C) — pure entry + landing rules.
 *
 * The assistant already drafted invitation words from the floating
 * panel, but the editor itself (story, programme) never named it, and
 * a story/programme draft had nowhere to land. This module decides
 * which writing entries each surface may promise and how an approved
 * programme draft becomes programme rows. It invents no capability:
 * visibility/capabilities are the panel-context server verdict
 * (deputy/anonymous invisible, demo writing-only — sample guests
 * never answer a question), and a draft only ever reaches a field
 * on the host's own approve tap in the panel. Nothing is sent.
 *
 * Persona-true context: a wedding editor offers invitation words,
 * the couple's story and the programme; an occasion ceremony has no
 * story field for guests, so it offers invitation + programme; a
 * plain settings page (company/conference) offers invitation +
 * thank-you. "Ask" rides along only where organizer query is real.
 */
import type { AiJourneyCapabilities } from "./ai-journey";
import { MAX_PROGRAMME_ROWS } from "./wedding-film";

export type AiEditorVariant = "editor" | "occasion" | "settings";
export type AiEditorEntryKind =
  | "invitation"
  | "story"
  | "programme"
  | "thank-you"
  | "ask";

export function aiEditorEntries(input: {
  variant: AiEditorVariant;
  /** Server visibility verdict (panel-context). False = deputy/anon. */
  visible: boolean;
  isDemo?: boolean;
  capabilities?: AiJourneyCapabilities;
}): AiEditorEntryKind[] {
  const cap = input.capabilities;
  if (!input.visible || !cap || !cap.writing) return [];
  const writing: AiEditorEntryKind[] =
    input.variant === "editor"
      ? ["invitation", "story", "programme"]
      : input.variant === "occasion"
        ? ["invitation", "programme"]
        : ["invitation", "thank-you"];
  // Demo: writing only — no ask, whatever a caller passes (D-AI6).
  if (input.isDemo) return writing;
  return cap.query ? [...writing, "ask"] : writing;
}

export interface ProgrammeSuggestionRow {
  time: string;
  labelEn: string;
  labelAr: string;
}

const ARABIC_INDIC = /[٠-٩]/g;

/**
 * An approved programme draft ("19:00 — Doors open" per line) into
 * programme rows, in the language the host is editing. The other
 * language's existing label at the same row is kept — approving a
 * suggestion in English must never erase the Arabic the host typed
 * (and vice versa). Lines without a time keep an empty time; a
 * draft with no usable line returns null so the approve handler can
 * refuse instead of wiping the programme. Capped at the film's own
 * row limit; labels capped at the stored 120 chars.
 */
export function parseProgrammeSuggestion(
  text: string,
  lang: "en" | "ar",
  existing: readonly ProgrammeSuggestionRow[],
): ProgrammeSuggestionRow[] | null {
  const rows: ProgrammeSuggestionRow[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    if (rows.length >= MAX_PROGRAMME_ROWS) break;
    const line = rawLine
      .replace(ARABIC_INDIC, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")
      .trim();
    if (!line) continue;
    const timed = /^(\d{1,2}:\d{2})\s*(?:[—–\-:،,]\s*)?(.+)$/.exec(line);
    const time = timed ? timed[1].padStart(5, "0") : "";
    const label = (timed ? timed[2] : line).trim().slice(0, 120);
    if (!label) continue;
    const prior = existing[rows.length];
    rows.push({
      time,
      labelEn: lang === "en" ? label : (prior?.labelEn ?? ""),
      labelAr: lang === "ar" ? label : (prior?.labelAr ?? ""),
    });
  }
  return rows.length > 0 ? rows : null;
}

/** A story/thank-you draft lands as the host's words: the guest
 *  placeholder (either language) never belongs in those fields. */
export function cleanEditorDraft(text: string): string {
  return text
    .split("[Guest Name]").join("")
    .split("[اسم الضيف]").join("")
    .replace(/^\s*[—–-]\s*/, "")
    .trim();
}
