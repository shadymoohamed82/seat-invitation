/**
 * Venue-parsing vocabulary + shared parse state: EN/AR word numbers,
 * Arabic normalisation, filler tokens, and the ParseState every scan
 * step reads/writes. Extracted verbatim from venue-parsing.ts
 * (check7 slice A, file-size ratchet); internal to the parser —
 * importers use venue-parsing.ts, never this module directly.
 */
import type { EntrancePosition, StagePosition } from "./venue-parsing-spec";

export const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
};

/**
 * v2.6 (P1-1): Arabic word numbers to twenty, standard + Egyptian
 * dialect. Multi-word forms ("اثنا عشر") are matched as phrases.
 */
const AR_WORD_NUMBERS: Record<string, number> = {
  "واحد": 1,
  "واحدة": 1,
  "اثنان": 2,
  "اثنين": 2,
  "ثلاثة": 3,
  "أربعة": 4,
  "اربعة": 4,
  "خمسة": 5,
  "ستة": 6,
  "سبعة": 7,
  "ثمانية": 8,
  "تسعة": 9,
  "عشرة": 10,
  "أحد عشر": 11,
  "احد عشر": 11,
  "اثنا عشر": 12,
  "اتناشر": 12,
  "ثلاثة عشر": 13,
  "تلاتاشر": 13,
  "أربعة عشر": 14,
  "اربعتاشر": 14,
  "خمسة عشر": 15,
  "خمستاشر": 15,
  "ستة عشر": 16,
  "ستاشر": 16,
  "سبعة عشر": 17,
  "سبعتاشر": 17,
  "ثمانية عشر": 18,
  "تمنتاشر": 18,
  "تسعة عشر": 19,
  "تسعتاشر": 19,
  "عشرون": 20,
  "عشرين": 20,
  // Construct-state forms — the ة drops before the counted noun
  // ("ست طاولات", "أربع طاولات", "ثماني طاولات"). Without these the
  // count word itself did not parse, and a whole table group
  // vanished with nothing flagging it (v2.6.1).
  "ثلاث": 3,
  "اربع": 4,
  "أربع": 4,
  "خمس": 5,
  "ست": 6,
  "سبع": 7,
  "ثماني": 8,
  "ثمان": 8,
  "تسع": 9,
  "عشر": 10,
};

export const WORD_ALT = Object.keys(WORD_NUMBERS).join("|");
export const AR_WORD_ALT = Object.keys(AR_WORD_NUMBERS)
  .sort((a, b) => b.length - a.length)
  .join("|");

export function wordToNumber(w: string): number | null {
  const lower = w.toLowerCase();
  if (WORD_NUMBERS[lower] !== undefined) return WORD_NUMBERS[lower];
  if (AR_WORD_NUMBERS[w] !== undefined) return AR_WORD_NUMBERS[w];
  const n = Number(w);
  return Number.isFinite(n) ? n : null;
}

/** Arabic word variants, normalised before matching (incl. Egyptian
 * dialect). Applied in order — the dual form first, so "ترابيزتين"
 * does not get eaten by the singular replacement. */
export function normaliseArabic(text: string): string {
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
    .replace(/الطاولة الرئيسية|طاولة الرئيس/g, "طاولة رئيسية")
    .replace(/من غير|بدون|مفيش|لا يوجد/g, "بدون");
}

/** Filler tokens stripped from the leftover text before it is shown
 * as "we didn't use this part". */
export const FILLER = new Set([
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
  "و", "في", "من", "إلى", "على", "مع", "عندي",
]);

export interface Candidate {
  index: number;
  value: number;
}

export function lastCandidate(cands: Candidate[]): number | null {
  if (cands.length === 0) return null;
  let best = cands[0];
  for (const c of cands) if (c.index >= best.index) best = c;
  return best.value;
}

/**
 * The shared working state of one parse: the normalised text, the
 * spans the scans claimed (for `unparsed`), and one candidate list
 * per numeric field plus the flag fields the feature steps fill in.
 * Steps take this object and nothing else, so the orchestrator is
 * just the call order.
 */
export interface ParseState {
  text: string;
  spans: Array<[number, number]>;
  roundTables: Candidate[];
  seatsPerRound: Candidate[];
  longTables: Candidate[];
  seatsPerLong: Candidate[];
  squareTables: Candidate[];
  seatsPerSquare: Candidate[];
  ovalTables: Candidate[];
  seatsPerOval: Candidate[];
  vipTables: Candidate[];
  danceFloor: Candidate[];
  groupPairs: Array<{ count: number; seats: number }>;
  kindChairSpans: Array<[number, number]>;
  headTable: boolean;
  headTableSeats: number | null;
  stagePosition: StagePosition | null;
  stageSize: "small" | "large" | null;
  screen: boolean;
  auctionArea: boolean;
  entrancePosition: EntrancePosition | null;
  vipNames: string[];
  unsupported: string[];
  guestCount: number | null;
  stageMentioned: boolean;
}

export function createParseState(text: string): ParseState {
  return {
    text,
    spans: [],
    roundTables: [],
    seatsPerRound: [],
    longTables: [],
    seatsPerLong: [],
    squareTables: [],
    seatsPerSquare: [],
    ovalTables: [],
    seatsPerOval: [],
    vipTables: [],
    danceFloor: [],
    groupPairs: [],
    kindChairSpans: [],
    headTable: false,
    headTableSeats: null,
    stagePosition: null,
    stageSize: null,
    screen: false,
    auctionArea: false,
    entrancePosition: null,
    vipNames: [],
    unsupported: [],
    guestCount: null,
    stageMentioned: false,
  };
}

/** Claim the span a match consumed, for the `unparsed` leftover. */
export function markSpan(state: ParseState, m: RegExpExecArray | null): void {
  if (m) state.spans.push([m.index, m.index + m[0].length]);
}

/** Run a regex over the text, claiming each match's span and
 * collecting the picked value (null = the phrase is used text, not
 * a number — e.g. a bare "كل طاولة"). */
export function scanInto(
  state: ParseState,
  re: RegExp,
  out: Candidate[],
  pick: (m: RegExpExecArray) => number | null,
): void {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(state.text)) !== null) {
    markSpan(state, m);
    const v = pick(m);
    if (v !== null) out.push({ index: m.index, value: v });
    if (m[0].length === 0) re.lastIndex++;
  }
}
