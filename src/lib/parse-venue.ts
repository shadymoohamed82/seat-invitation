/**
 * Venue-description parser (v2.3) — the host describes the place in
 * his own words (EN or AR) and the parser fills a structured HallSpec
 * the generator can draw.
 *
 * Deliberately boring, same discipline as parse-guest-list.ts: regexes
 * over normalised text, a fixed field list, no heuristics that cannot
 * be written as a test. It never invents tables to reach a guest
 * count, never silently drops what it did not understand (that text
 * comes back as `unparsed`), and every field says whether it was
 * UNDERSTOOD (matched explicitly) or ASSUMED (filled from a default)
 * — the review screen shows the difference, so the host spots a
 * misread before anything goes live.
 *
 * What it cannot do (said plainly in the UI, not hidden): understand
 * atmosphere ("a cozy hall with warm lights"), read a photo, infer a
 * number it was not told, or resolve contradictions — for a field the
 * LAST number in the text wins, and the review screen shows the
 * number plainly.
 */
import { normaliseDigits } from "./parse-guest-list";

export interface HallSpec {
  roundTables: number;
  seatsPerRound: number;
  longTables: number;
  seatsPerLong: number;
  vipTables: number;
  danceFloor: boolean;
}

export type HallSpecField = keyof HallSpec;

/** The standard hall (8 round × 10 + 2 long × 20) — the fallback when
 * the parser understood nothing, and the default for every field the
 * description did not name. All of it is marked ASSUMED, never
 * presented as understood. One exception, in parseVenueDescription:
 * when the host named round tables but not long ones, longTables
 * falls to 0 — the standard hall's long tables do not fit beside
 * more than 8 round tables. */
export const DEFAULT_HALL_SPEC: HallSpec = {
  roundTables: 8,
  seatsPerRound: 10,
  longTables: 2,
  seatsPerLong: 20,
  vipTables: 2,
  danceFloor: true,
};

export const MAX_VENUE_DESCRIPTION_CHARS = 500;

export interface ParsedVenueDescription {
  spec: HallSpec;
  /** True when the value was matched explicitly in the text. */
  understood: Record<HallSpecField, boolean>;
  /** Text the parser did not use — shown to the host, never dropped. */
  unparsed: string;
  /** A guest count the host mentioned ("200 guests") — a sanity hint
   * only. It never invents tables. Null when not mentioned. */
  guestCount: number | null;
  /** The host described rows of chairs — the Cinema rows shape, not a
   * round-tables hall. The review screen suggests that card instead. */
  suggestCinema: boolean;
  /** The stage was mentioned ("stage at the far end"). Recognised as
   * a word, NOT acted on: the stage stays at the far end in v2.3. */
  stageMentioned: boolean;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
};

/** Arabic word variants, normalised before matching (incl. Egyptian
 * dialect). Applied in order — the dual form first, so "ترابيزتين"
 * does not get eaten by the singular replacement. */
function normaliseArabic(text: string): string {
  return text
    .replace(/ترابيزتين|طاولتين/g, "طاولتين")
    .replace(/ترابيزة|طربيزة|ترابيزات|طرابيز|ترابيز|طاولات|طاولة/g, "طاولة")
    .replace(/مدورة|دائرية|مستديرة/g, "مدورة")
    .replace(/كرسي|كراسي|مقعد|مقاعد/g, "كرسي")
    .replace(/ضيوف (?:ال)?مهمين|كبار الضيوف|ضيف (?:ال)?مهم/g, "VIP")
    .replace(/ساحة رقص|دانس فلور|حلبة رقص/g, "ساحة")
    // v2.5 (B): "ورقص" / "رقص" on its own means dancing too — it is
    // a dance-floor mention, not unused text. It maps AFTER the
    // phrases above, so "ساحة رقص" stays one word, not two.
    .replace(/رقص/g, "ساحة")
    .replace(/المسرح/g, "مسرح")
    .replace(/من غير|بدون|مفيش|لا يوجد/g, "بدون");
}

/** Filler tokens stripped from the leftover text before it is shown
 * as "we didn't use this part". */
const FILLER = new Set([
  "a", "an", "the", "and", "with", "of", "at", "in", "on", "for", "please",
  "my", "our", "is", "are", "it", "this", "that",
  // v2.5 (B): "12 tables of 8 chairs" — the word "chairs" is
  // understood (the number before it is the per-table seats), so it
  // must not surface as unused text. Same for its siblings.
  "chair", "chairs", "seat", "seats", "table", "tables", "كرسي",
  // Positional words the parser cannot act on in v2.3 ("at the front",
  // "in the middle") — not dropped silently from the spec, they were
  // never a field; they just do not belong in "we didn't use this".
  "front", "middle", "back", "far", "end",
  "و", "في", "من", "إلى", "على", "مع",
]);

interface Candidate {
  index: number;
  value: number;
}

function lastCandidate(cands: Candidate[]): number | null {
  if (cands.length === 0) return null;
  let best = cands[0];
  for (const c of cands) if (c.index >= best.index) best = c;
  return best.value;
}

export function parseVenueDescription(input: string): ParsedVenueDescription {
  if (typeof input !== "string") input = "";
  if (input.length > MAX_VENUE_DESCRIPTION_CHARS) {
    throw new Error(
      "That description is too long — at most 500 characters.",
    );
  }
  const raw = input.trim();
  // Matching runs on a normalised copy: Arabic-Indic digits → Western,
  // Arabic word variants → one canonical word, English lowercased.
  // The host's original text is kept on the review screen ("You said"),
  // so normalising the working copy loses nothing the host sees.
  const text = normaliseArabic(normaliseDigits(raw)).toLowerCase();
  const spans: Array<[number, number]> = [];
  const mark = (m: RegExpExecArray | null) => {
    if (m) spans.push([m.index, m.index + m[0].length]);
  };

  const roundTables: Candidate[] = [];
  const seatsPerRound: Candidate[] = [];
  const longTables: Candidate[] = [];
  const seatsPerLong: Candidate[] = [];
  const vipTables: Candidate[] = [];
  const danceFloor: Candidate[] = [];

  const scan = (
    re: RegExp,
    out: Candidate[],
    pick: (m: RegExpExecArray) => number | null,
  ) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      mark(m);
      const v = pick(m);
      if (v !== null) out.push({ index: m.index, value: v });
      if (m[0].length === 0) re.lastIndex++;
    }
  };

  // --- Round tables -------------------------------------------------
  // A count followed by VIP ("2 tables VIP", "2 طاولة VIP") is a VIP
  // count, not a total — the lookaheads keep it out of this list.
  // (\b after tables? stops the regex backtracking to "table" and
  // dodging the lookahead.)
  scan(/(\d+)\s*round\s+tables?\b(?!\s*vip)/g, roundTables, (m) => Number(m[1]));
  scan(/(\d+)\s*طاولة\s*مدورة(?!\s*ل{0,2}vip)/g, roundTables, (m) => Number(m[1]));
  // "10 tables" / "10 طاولة" with no kind word → round (the common case).
  scan(/(\d+)\s*tables?\b(?!\s*of\s+\d+\s*long)(?!\s*vip)/g, roundTables, (m) => Number(m[1]));
  scan(/(\d+)\s*طاولة(?!\s*طويلة)(?!\s*ل{0,2}vip)/g, roundTables, (m) => Number(m[1]));
  // v2.5 (B): "كل" means "each table" — "كل طاولة ٨ كراسي" is 8
  // seats per table, and a bare "كل طاولة" is at least used text,
  // never "we didn't understand this part".
  scan(/كل طاولة\s*(\d+)\s*كرسي/g, seatsPerRound, (m) => Number(m[1]));
  scan(/كل طاولة/g, seatsPerRound, () => null);
  // Dual form, no digit: "ترابيزتين" = 2 tables — only when no
  // numbered count was given (a number always beats the dual), and
  // not when it is a VIP count ("ترابيزتين للضيوف المهمين").
  if (roundTables.length === 0) scan(/طاولتين(?!\s*ل{0,2}vip)/g, roundTables, () => 2);
  // "10 tables of 8" — the second number is seats per round table.
  scan(/(\d+)\s*(?:round\s+)?tables?\s+of\s+(\d+)/g, seatsPerRound, (m) => Number(m[2]));
  scan(/(\d+)\s*طاولة\s*(?:مدورة\s*)?كل واحدة\s*(\d+)\s*كرسي/g, seatsPerRound, (m) => Number(m[2]));
  scan(/(\d+)\s*(?:seats?|chairs?)\s*(?:each|per\s+table|on\s+each)/g, seatsPerRound, (m) => Number(m[1]));
  // "12 tables 10 chairs" / "12 طاولة 10 كراسي" — the bare number
  // after the tables is the per-table seat count.
  scan(/tables?\s+(\d+)\s*(?:seats?|chairs?)/g, seatsPerRound, (m) => Number(m[1]));
  scan(/طاولة\s*(\d+)\s*كرسي/g, seatsPerRound, (m) => Number(m[1]));
  scan(/كل واحدة\s*(\d+)\s*كرسي/g, seatsPerRound, (m) => Number(m[1]));
  scan(/(\d+)\s*كرسي\s*لكل طاولة/g, seatsPerRound, (m) => Number(m[1]));

  // --- Long tables --------------------------------------------------
  scan(/(\d+)\s*long\s+tables?\s+of\s+(\d+)/g, longTables, (m) => Number(m[1]));
  scan(/(\d+)\s*long\s+tables?/g, longTables, (m) => Number(m[1]));
  scan(/(\d+)\s*طاولة\s*طويلة/g, longTables, (m) => Number(m[1]));
  // "a long table" / "طاولة طويلة" with no number → 1 long table —
  // only when no numbered count was given.
  if (longTables.length === 0) {
    scan(/\blong\s+table\b/g, longTables, () => 1);
    scan(/طاولة\s*طويلة/g, longTables, () => 1);
  }
  scan(/(\d+)\s*long\s+tables?\s+of\s+(\d+)/g, seatsPerLong, (m) => Number(m[2]));
  scan(/(\d+)\s*طاولة\s*طويلة\s*(\d+)\s*كرسي/g, seatsPerLong, (m) => Number(m[2]));
  scan(/طاولة\s*طويلة\s*(\d+)\s*كرسي/g, seatsPerLong, (m) => Number(m[1]));

  // --- VIP tables ---------------------------------------------------
  scan(/(\d+)\s*vip\s+tables?/g, vipTables, (m) => Number(m[1]));
  scan(/(\d+)\s*(?:round\s+)?tables?\s+vip/g, vipTables, (m) => Number(m[1]));
  scan(/(first\s+)?(one|two|three|four|\d+)\s+(?:round\s+)?tables?\s+vip/g, vipTables, (m) =>
    WORD_NUMBERS[m[2]] ?? Number(m[2]),
  );
  scan(/first\s+(?:round\s+)?tables?\s+vip/g, vipTables, () => 1);
  scan(/(\d+)\s*طاولة.*vip/g, vipTables, (m) => Number(m[1]));
  scan(/طاولتين\s*ل{0,2}vip/g, vipTables, () => 2);
  scan(/أول\s+طاولة\s*vip/g, vipTables, () => 1);
  scan(/أول\s+طاولتين\s*vip/g, vipTables, () => 2);

  // --- Dance floor --------------------------------------------------
  // Positive mentions ("dance floor", "ساحة") and negative ones
  // ("no dance floor", "بدون ساحة") share one candidate list, value
  // 1 = yes, 0 = no; the LAST mention in the text wins (contradictions
  // resolved the same way as every other field). The positive
  // patterns carry a lookbehind so "no dance floor" does not ALSO
  // match as a positive at a later index.
  scan(/(?<!no\s)(?<!without\s)(?<!without\sa\s)\bdance[-\s]?floor\b/g, danceFloor, () => 1);
  scan(/(?<!بدون\s)ساحة/g, danceFloor, () => 1);
  scan(/no\s+dance[-\s]?floor/g, danceFloor, () => 0);
  scan(/without\s+(?:a\s+)?dance[-\s]?floor/g, danceFloor, () => 0);
  scan(/بدون\s+ساحة/g, danceFloor, () => 0);

  // --- Guest count (hint only — never invents tables) ---------------
  let guestCount: number | null = null;
  {
    const re = /(\d+)\s*(?:guests?|ضيف)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      mark(m);
      guestCount = Number(m[1]);
    }
  }

  // --- Rows of chairs → suggest the Cinema rows card ----------------
  const suggestCinema =
    /\brows?\s+of\s+(?:chairs?|seats?)\b/.test(text) ||
    /\bcinema\b/.test(text) ||
    /صفوف\s*(?:كراسي|كرسي|مقاعد|مقعد)/.test(text) ||
    /سينما/.test(text);
  if (suggestCinema) {
    // Mark the rows phrase as used, so it does not surface as unparsed.
    for (const re of [
      /\brows?\s+of\s+(?:chairs?|seats?)\b/g,
      /\bcinema\b/g,
      /صفوف\s*(?:كراسي|كرسي|مقاعد|مقعد)/g,
      /سينما/g,
    ]) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) mark(m);
    }
  }

  const stageMentioned = /\bstage\b/.test(text) || /مسرح/.test(text);
  if (stageMentioned) {
    for (const re of [/\bstage\b[^,.;]*/g, /مسرح[^,.;]*/g]) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) mark(m);
    }
  }

  const spec: HallSpec = { ...DEFAULT_HALL_SPEC };
  const understood: Record<HallSpecField, boolean> = {
    roundTables: false,
    seatsPerRound: false,
    longTables: false,
    seatsPerLong: false,
    vipTables: false,
    danceFloor: false,
  };
  const apply = (field: HallSpecField, cands: Candidate[]) => {
    const v = lastCandidate(cands);
    if (v !== null) {
      (spec as unknown as Record<string, number | boolean>)[field] = v;
      understood[field] = true;
    }
  };
  apply("roundTables", roundTables);
  apply("seatsPerRound", seatsPerRound);
  apply("longTables", longTables);
  apply("seatsPerLong", seatsPerLong);
  apply("vipTables", vipTables);
  // When the host named round tables but said nothing about long
  // ones, the long-table default must NOT leak in: the standard
  // hall's 2 long tables only fit beside 8 round tables or fewer,
  // so a host who asked for 10 round tables would get a hall the
  // generator refuses to draw. Long tables are assumed ONLY when
  // the host said nothing about tables at all.
  if (understood.roundTables && !understood.longTables) {
    spec.longTables = 0;
  }
  // danceFloor candidates carry 1 = yes, 0 = no; the last mention
  // wins. No candidate means the default (yes) stands, marked
  // assumed.
  if (danceFloor.length > 0) {
    spec.danceFloor = lastCandidate(danceFloor) === 1;
    understood.danceFloor = true;
  }
  // "200 guests" with no table counts: the default spec stands, all
  // assumed — the review screen says the guest count was understood
  // but the tables were not.

  // --- Unparsed: whatever no pattern claimed -------------------------
  let unparsed = "";
  if (raw) {
    const kept: string[] = [];
    let cursor = 0;
    const sorted = [...spans].sort((a, b) => a[0] - b[0]);
    for (const [s, e] of sorted) {
      if (s > cursor) kept.push(text.slice(cursor, s));
      cursor = Math.max(cursor, e);
    }
    if (cursor < text.length) kept.push(text.slice(cursor));
    unparsed = kept
      .join(" ")
      .replace(/[.,;:!?،؛؟()"]/g, " ")
      .split(/\s+/)
      .filter((t) => t && !FILLER.has(t) && !/^\d+$/.test(t))
      .join(" ")
      .trim();
    if (unparsed.length > 200) unparsed = unparsed.slice(0, 200).trim();
  }

  return { spec, understood, unparsed, guestCount, suggestCinema, stageMentioned };
}

/** Total seats a spec draws (round + long). */
export function hallSpecSeatTotal(spec: HallSpec): number {
  return spec.roundTables * spec.seatsPerRound + spec.longTables * spec.seatsPerLong;
}

/**
 * v2.5 (B): the fields the description did NOT name — the review
 * screen must ask the host to confirm these instead of silently
 * using defaults ("٥ طاولات و٢ طاولة طويلة" used to take defaults
 * for seats-per-table, VIP and the dance floor without asking).
 */
export function assumedFields(parsed: ParsedVenueDescription): HallSpecField[] {
  const fields: HallSpecField[] = [
    "roundTables",
    "seatsPerRound",
    "longTables",
    "seatsPerLong",
    "vipTables",
    "danceFloor",
  ];
  return fields.filter((f) => !parsed.understood[f]);
}
