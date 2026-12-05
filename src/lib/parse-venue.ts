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

export interface TableGroup {
  /** How many tables of this size. */
  count: number;
  /** Seats on each of those tables. */
  seats: number;
}

export type StagePosition = "front" | "left" | "right" | "back";
export type EntrancePosition = "centre" | "left" | "right" | "back";

export interface HallSpec {
  roundTables: number;
  seatsPerRound: number;
  longTables: number;
  seatsPerLong: number;
  vipTables: number;
  danceFloor: boolean;
  /**
   * v2.28: square and oval tables — the two new shapes. Optional
   * (older literals omit them) and defaulted to 0 / 8 / 0 / 10
   * wherever a spec is read.
   */
  squareTables?: number;
  seatsPerSquare?: number;
  ovalTables?: number;
  seatsPerOval?: number;
  /**
   * v2.6 (P1-1): mixed table sizes — a list of groups, not two
   * scalars. "Six tables of 8 and four of 10" is [{count:6,seats:8},
   * {count:4,seats:10}]. Null = the scalar fields above are the spec
   * (one size per kind). The generator draws the groups; the scalar
   * fields stay as the summary (total round tables / seats of the
   * first group) so older readers keep working.
   */
  tableGroups?: TableGroup[] | null;
  /** v2.6: a long head table at the front (banquet/gala), with its seat count. */
  headTable?: boolean;
  headTableSeats?: number;
  /** v2.6: where the stage sits, and whether it is large. */
  stagePosition?: StagePosition;
  stageSize?: "small" | "large";
  /** v2.6: a screen behind/above the stage. */
  screen?: boolean;
  /** v2.7: reserve a centre clearing for the dance floor in a
   * 3-column hall (9–12 round tables) — the two middle-column tables
   * nearest the dance floor are not drawn (cost: 2 tables). The
   * review screen offers this as the fix; it is not parsed from
   * free text, the host picks it. */
  danceFloorClearing?: boolean;
  /** v2.6: a marked auction area (gala). */
  auctionArea?: boolean;
  /** v2.6: where the entrance sits. */
  entrancePosition?: EntrancePosition;
  /** v2.6: optional names for VIP tables ("Acme"), in order. */
  vipNames?: string[];
}

export type HallSpecField =
  | "roundTables"
  | "seatsPerRound"
  | "longTables"
  | "seatsPerLong"
  | "vipTables"
  | "danceFloor"
  | "tableGroups"
  | "headTable"
  | "stagePosition"
  | "screen"
  | "auctionArea"
  | "entrancePosition"
  | "squareTables"
  | "seatsPerSquare"
  | "ovalTables"
  | "seatsPerOval";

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
  squareTables: 0,
  seatsPerSquare: 8,
  ovalTables: 0,
  seatsPerOval: 10,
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
  /** The stage was mentioned ("stage at the far end"). Recognised as
   * a word, NOT acted on: the stage stays at the far end in v2.3. */
  stageMentioned: boolean;
  /**
   * v2.6 (P1-1): a field the host named twice with different numbers
   * ("10 tables… no wait, 12") — the LAST number wins, and the review
   * screen flags it ("you said 10, then 12 — we used 12") instead of
   * hoping the host spots it. One entry per contradicted field.
   */
  contradictions: string[];
  /**
   * v2.6 (P1-1): capacity vs the mentioned guest count, for the
   * review screen ("your tables seat 120 — you mentioned 200
   * guests"). Null when they agree (within 10%) or no guest count
   * was mentioned.
   */
  capacityNote: string | null;
  /**
   * v2.6 (P1-1): things the host asked for that this version cannot
   * draw — two rooms, an outdoor area, a second floor. Named
   * honestly on the review screen instead of silently drawing half
   * the event.
   */
  unsupported: string[];
}

const WORD_NUMBERS: Record<string, number> = {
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

const WORD_ALT = Object.keys(WORD_NUMBERS).join("|");
const AR_WORD_ALT = Object.keys(AR_WORD_NUMBERS)
  .sort((a, b) => b.length - a.length)
  .join("|");

function wordToNumber(w: string): number | null {
  const lower = w.toLowerCase();
  if (WORD_NUMBERS[lower] !== undefined) return WORD_NUMBERS[lower];
  if (AR_WORD_NUMBERS[w] !== undefined) return AR_WORD_NUMBERS[w];
  const n = Number(w);
  return Number.isFinite(n) ? n : null;
}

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
    .replace(/الطاولة الرئيسية|طاولة الرئيس/g, "طاولة رئيسية")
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
  "و", "في", "من", "إلى", "على", "مع", "عندي",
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
  const squareTables: Candidate[] = [];
  const seatsPerSquare: Candidate[] = [];
  const ovalTables: Candidate[] = [];
  const seatsPerOval: Candidate[] = [];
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
  scan(/(\d+)\s*طاولة(?!\s*طويلة)(?!\s*مربعة)(?!\s*بيضاوية)(?!\s*ل{0,2}vip)/g, roundTables, (m) => Number(m[1]));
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

  // --- Word numbers to twenty (v2.6, P1-1) ------------------------
  // "Twelve tables of ten" is a natural sentence and it used to not
  // parse at all (word numbers stopped at four). Both languages.
  scan(new RegExp(`(${WORD_ALT})\\s*round\\s+tables?\\b`, "g"), roundTables, (m) => wordToNumber(m[1]));
  scan(new RegExp(`(${WORD_ALT})\\s*tables?\\b`, "g"), roundTables, (m) => wordToNumber(m[1]));
  scan(new RegExp(`(${WORD_ALT})\\s*tables?\\s+of\\s+(\\d+)`, "g"), seatsPerRound, (m) => Number(m[2]));
  scan(new RegExp(`(${AR_WORD_ALT})\\s*طاولة`, "g"), roundTables, (m) => wordToNumber(m[1]));
  scan(new RegExp(`(${AR_WORD_ALT})\\s*طاولة\\s*(?:مدورة\\s*)?كل واحدة\\s*(\\d+)\\s*كرسي`, "g"), seatsPerRound, (m) => Number(m[2]));

  // --- Table groups: mixed sizes (v2.6, P1-1) ---------------------
  // "Six tables of 8 and four tables of 10" — a list of (count,
  // seats) pairs. Each "N tables of M" phrase is one group; the
  // scalar fields above stay the summary (total tables / first
  // group's seats) so older readers keep working.
  const groupPairs: Array<{ count: number; seats: number }> = [];
  {
    const re = /(\d+)\s*(?:round\s+)?tables?\s+of\s+(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      mark(m);
      groupPairs.push({ count: Number(m[1]), seats: Number(m[2]) });
    }
  }
  {
    const re = new RegExp(`(${WORD_ALT})\\s*tables?\\s+of\\s+(\\d+)`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const n = wordToNumber(m[1]);
      if (n !== null) groupPairs.push({ count: n, seats: Number(m[2]) });
    }
  }
  {
    const re = /(\d+)\s*طاولة\s*(?:مدورة\s*)?كل واحدة\s*(\d+)\s*كرسي/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      groupPairs.push({ count: Number(m[1]), seats: Number(m[2]) });
    }
  }
  // Arabic groups, digits or words (v2.6.1): "6 طاولة 8",
  // "٦ طاولة ٨" (digits are normalised before matching),
  // "ست طاولة 8", "ستة طاولة ثمانية كرسي", "واربع طاولة 10".
  // The count and the seats are each a digit or a word number, so
  // all four combinations parse. The "و" conjunction attaches to
  // the count word ("واربع"), and the count may be a construct-state
  // form ("ست"). "طاولة طويلة" (long) and "طاولة رئيسية" (head) do
  // not match — the word after طاولة is not a number there — so a
  // long or head table is never mistaken for a round group. A group
  // with no seat number ("ست طاولة واربع طاولة 10") matches nothing
  // here, so it falls back to the scalar path and surfaces in
  // `unparsed` instead of being silently dropped.
  {
    const re = new RegExp(
      `(?:(\\d+)|و?(${AR_WORD_ALT}))\\s*طاولة\\s*(?:مدورة\\s*)?(?:(\\d+)|(${AR_WORD_ALT}))(?:\\s*كرسي)?`,
      "g",
    );
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      mark(m);
      const count = m[1] !== undefined ? Number(m[1]) : wordToNumber(m[2]);
      const seats = m[3] !== undefined ? Number(m[3]) : wordToNumber(m[4]);
      if (count !== null && seats !== null) groupPairs.push({ count, seats });
    }
  }

  // --- Head table, stage, screen, auction, entrance (v2.6, P1-1) --
  // These are the features that make a hall THAT hall. Each is a
  // spec field now — the generator places them as first-class
  // geometry, not labels — and the review screen states where each
  // one was placed.
  let headTable = false;
  let headTableSeats: number | null = null;
  {
    const re = /(?:head\s+table|طاولة رئيسية)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      mark(m);
      headTable = true;
    }
    const seatsRe = /(?:head\s+table|طاولة رئيسية)[^,.;]{0,24}?(\d+)/g;
    let sm: RegExpExecArray | null;
    while ((sm = seatsRe.exec(text)) !== null) headTableSeats = Number(sm[1]);
  }
  let stagePosition: StagePosition | null = null;
  let stageSize: "small" | "large" | null = null;
  {
    const posRe = /stage\s+(?:on\s+the\s+)?(left|right|front|back)/g;
    let m: RegExpExecArray | null;
    while ((m = posRe.exec(text)) !== null) {
      mark(m);
      stagePosition = m[1] as StagePosition;
    }
    if (/مسرح\s+على\s+اليسار/.test(text)) stagePosition = "left";
    if (/مسرح\s+على\s+اليمين/.test(text)) stagePosition = "right";
    if (/مسرح\s+في\s+الأمام/.test(text)) stagePosition = "front";
    if (/مسرح\s+في\s+الخلف/.test(text)) stagePosition = "back";
    // The size only counts when the stage's place is stated too
    // ("a large stage on the left") or the sentence says what it IS
    // ("the stage is large") — a bare "large stage" in atmospheric
    // text ("a cozy hall with a large stage") is not an instruction.
    if (stagePosition !== null || /\bstage\s+is\s+(?:large|wide|big|small)\b/.test(text)) {
      if (/\b(?:large|wide|big)\s+stage\b/.test(text) || /\bstage\s+is\s+(?:large|wide|big)\b/.test(text)) stageSize = "large";
      else if (/\bsmall\s+stage\b/.test(text) || /\bstage\s+is\s+small\b/.test(text)) stageSize = "small";
    }
    // A bare stage mention ("a large stage") is NOT a position — it
    // stays stageMentioned only, and the spec keeps the default
    // (front, assumed). Only an explicit position sets the field.
  }
  let screen = false;
  {
    // "screen area" is one phrase — the zone noun consumes the
    // trailing "area", or the review says "We didn't use this part:
    // area" while the screen IS drawn (same wart as "auction area").
    const re = /\bscreen(?:\s+areas?)?\b|شاشة/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      mark(m);
      screen = true;
    }
  }
  let auctionArea = false;
  {
    // "auction area" / "منطقة مزاد" is one phrase — same rule as
    // the screen above: the consumed phrase leaves no stray word
    // in `unparsed`.
    const re = /\bauction(?:\s+areas?)?\b|(?:منطقة\s+)?مزاد/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      mark(m);
      auctionArea = true;
    }
  }
  let entrancePosition: EntrancePosition | null = null;
  {
    const posRe = /entrance\s+(?:on\s+the\s+)?(left|right|centre|center|back)/g;
    let m: RegExpExecArray | null;
    while ((m = posRe.exec(text)) !== null) {
      mark(m);
      entrancePosition = (m[1] === "center" ? "centre" : m[1]) as EntrancePosition;
    }
    if (/المدخل\s+على\s+اليسار/.test(text)) entrancePosition = "left";
    if (/المدخل\s+على\s+اليمين/.test(text)) entrancePosition = "right";
    if (/المدخل\s+في\s+الخلف/.test(text)) entrancePosition = "back";
  }
  // VIP table names ("the sponsor table for Acme") — optional names
  // in order, shown to the guest and signed off by the host.
  const vipNames: string[] = [];
  {
    const re = /(?:sponsor\s+table|vip\s+table)\s+(?:for|named)\s+([A-Za-z][A-Za-z0-9 .&-]{1,30})/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) vipNames.push(m[1].trim());
  }

  // --- Unsupported, named honestly (v2.6, P1-1) --------------------
  const unsupported: string[] = [];
  if (/\btwo\s+rooms?\b/.test(text) || /قاعتين|غرفتين/.test(text)) {
    unsupported.push("two rooms — this version draws one room; pick the main room");
  }
  if (/\boutdoor\b/.test(text) || /في الهواء الطلق|تحت الشجر|under\s+the\s+trees/.test(text)) {
    unsupported.push("outdoor area — this version draws an indoor hall; the Garden hall type covers outdoor layouts");
  }
  if (/\bsecond\s+floor\b/.test(text) || /دور ثان/.test(text)) {
    unsupported.push("a second floor — this version draws one floor");
  }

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

  // --- Square + oval tables (v2.28) --------------------------------
  scan(/(\d+)\s*square\s+tables?\s+of\s+(\d+)/g, squareTables, (m) => Number(m[1]));
  scan(/(\d+)\s*square\s+tables?/g, squareTables, (m) => Number(m[1]));
  scan(/(\d+)\s*طاولة\s*مربعة/g, squareTables, (m) => Number(m[1]));
  scan(/(\d+)\s*square\s+tables?\s+of\s+(\d+)/g, seatsPerSquare, (m) => Number(m[2]));
  scan(/(\d+)\s*طاولة\s*مربعة\s*(\d+)\s*كرسي/g, seatsPerSquare, (m) => Number(m[2]));
  scan(/(\d+)\s*oval\s+tables?\s+of\s+(\d+)/g, ovalTables, (m) => Number(m[1]));
  scan(/(\d+)\s*oval\s+tables?/g, ovalTables, (m) => Number(m[1]));
  scan(/(\d+)\s*طاولة\s*بيضاوية/g, ovalTables, (m) => Number(m[1]));
  scan(/(\d+)\s*oval\s+tables?\s+of\s+(\d+)/g, seatsPerOval, (m) => Number(m[2]));
  scan(/(\d+)\s*طاولة\s*بيضاوية\s*(\d+)\s*كرسي/g, seatsPerOval, (m) => Number(m[2]));

  // --- Per-table chairs bound to the kind just named (v2.28) -------
  // "8 long tables, 10 chairs each" used to set seatsPerRound (the
  // generic "N chairs each" pattern) while seatsPerLong stayed at
  // the 20 default — the photo hall came back as 8 long tables of
  // 20. When a chairs phrase follows a long/square/oval mention
  // within a clause, the chairs belong to THAT kind. The spans are
  // kept so the generic round-seats candidates inside them can be
  // dropped below instead of double-counting the same phrase.
  const kindChairSpans: Array<[number, number]> = [];
  const bindKindSeats = (
    re: RegExp,
    out: Candidate[],
  ): void => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      mark(m);
      kindChairSpans.push([m.index, m.index + m[0].length]);
      out.push({ index: m.index, value: Number(m[1]) });
      if (m[0].length === 0) re.lastIndex++;
    }
  };
  bindKindSeats(/long\s+tables?[^.;]{0,40}?(\d+)\s*(?:seats?|chairs?)/g, seatsPerLong);
  bindKindSeats(/طاولة\s*طويلة[^.;]{0,40}?(\d+)\s*كرسي/g, seatsPerLong);
  bindKindSeats(/square\s+tables?[^.;]{0,40}?(\d+)\s*(?:seats?|chairs?)/g, seatsPerSquare);
  bindKindSeats(/طاولة\s*مربعة[^.;]{0,40}?(\d+)\s*كرسي/g, seatsPerSquare);
  bindKindSeats(/oval\s+tables?[^.;]{0,40}?(\d+)\s*(?:seats?|chairs?)/g, seatsPerOval);
  bindKindSeats(/طاولة\s*بيضاوية[^.;]{0,40}?(\d+)\s*كرسي/g, seatsPerOval);
  // A chairs number inside a kind-bound phrase is that kind's seats,
  // not the round tables' — drop it from the round candidates. (The
  // generic scans above already ran; filtering here is the one place
  // that sees both.)
  for (let i = seatsPerRound.length - 1; i >= 0; i--) {
    const idx = seatsPerRound[i].index;
    if (kindChairSpans.some(([s, e]) => idx >= s && idx < e)) {
      seatsPerRound.splice(i, 1);
    }
  }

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
  // (?:\s+areas?)? — "dance floor area" is one phrase, like
  // "auction area" / "screen area" below: the zone noun consumes
  // the trailing "area", or the review says "We didn't use this
  // part: area" while the floor IS drawn. The negative branches
  // consume it too ("no dance floor area" is still no floor).
  scan(/(?<!no\s)(?<!without\s)(?<!without\sa\s)\bdance[-\s]?floor(?:\s+areas?)?\b/g, danceFloor, () => 1);
  scan(/(?<!بدون\s)ساحة/g, danceFloor, () => 1);
  scan(/no\s+dance[-\s]?floor(?:\s+areas?)?/g, danceFloor, () => 0);
  scan(/without\s+(?:a\s+)?dance[-\s]?floor(?:\s+areas?)?/g, danceFloor, () => 0);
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

  // --- Rows of chairs ------------------------------------------------
  // Rows are not offered any more (the Cinema rows shape was
  // removed): a rows description parses as nothing — no tables are
  // invented from it, and the words surface in `unparsed` below so
  // the host sees they were not used, instead of the review screen
  // suggesting a card the host cannot pick. Nothing here marks the
  // rows phrase as used.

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
    tableGroups: false,
    headTable: false,
    stagePosition: false,
    screen: false,
    auctionArea: false,
    entrancePosition: false,
    squareTables: false,
    seatsPerSquare: false,
    ovalTables: false,
    seatsPerOval: false,
  };
  // v2.6 (P1-1): contradictions — a field named twice with different
  // numbers. Last wins (as before), but the review screen must flag
  // it, so record the first and last values.
  const contradictions: string[] = [];
  const contradictionFor = (cands: Candidate[], label: string): void => {
    const distinct: number[] = [];
    for (const c of cands) if (!distinct.includes(c.value)) distinct.push(c.value);
    if (distinct.length > 1) {
      contradictions.push(
        `${label}: you said ${distinct[0]}, then ${distinct[distinct.length - 1]} — we used ${distinct[distinct.length - 1]}`,
      );
    }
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
  apply("squareTables", squareTables);
  apply("seatsPerSquare", seatsPerSquare);
  apply("ovalTables", ovalTables);
  apply("seatsPerOval", seatsPerOval);
  apply("vipTables", vipTables);
  // Table groups (v2.6): two or more distinct (count, seats) pairs
  // replace the scalar summary — the generator draws the groups.
  // A correction ("10 tables of 8, actually 12 tables of 10") is one
  // field named twice, NOT two groups — the last number wins, and the
  // contradiction flag says so. Groups need an explicit "and".
  const isCorrection = /\bactually\b|\bno\s+wait\b|بل|يعني|بدل/.test(text);
  if (groupPairs.length >= 2 && !isCorrection) {
    const seen = new Map<string, TableGroup>();
    for (const p of groupPairs) seen.set(`${p.count}x${p.seats}`, p);
    const groups = [...seen.values()];
    const totalTables = groups.reduce((n, g) => n + g.count, 0);
    if (totalTables > 0 && totalTables <= 30) {
      spec.tableGroups = groups;
      spec.roundTables = totalTables;
      spec.seatsPerRound = groups[0].seats;
      understood.tableGroups = true;
      understood.roundTables = true;
      understood.seatsPerRound = true;
    }
  }
  // One parsed group is not "groups" (that needs two), but its seat
  // number is still understood — "10 طاولة 8" means 8 seats a table,
  // not the 10-seat default. Without this the 8 vanished while
  // `unparsed` stayed empty. Only when nothing else set the seats
  // (an explicit "كل واحدة … كرسي" or "of N" always wins).
  if (!spec.tableGroups && groupPairs.length === 1 && !understood.seatsPerRound) {
    spec.seatsPerRound = groupPairs[0].seats;
    understood.seatsPerRound = true;
  }
  // Contradictions, after the groups decision (v2.6.1): two groups
  // name two counts and two seat numbers because they ARE two
  // groups — "6 tables of 8 and 4 tables of 10" is not the host
  // changing their mind, so flagging "you said 6, then 4 — we used
  // 4" misdescribes the hall. The round/seats contradiction only
  // fires when no groups formed (a real correction). Long and VIP
  // tables have no groups, so their flag always applies.
  if (!spec.tableGroups) {
    contradictionFor(roundTables, "Round tables");
    contradictionFor(seatsPerRound, "Seats per round table");
  }
  contradictionFor(longTables, "Long tables");
  contradictionFor(vipTables, "VIP tables");
  if (headTable) {
    spec.headTable = true;
    if (headTableSeats !== null) spec.headTableSeats = headTableSeats;
    understood.headTable = true;
  }  if (stagePosition !== null) {
    spec.stagePosition = stagePosition;
    if (stageSize !== null) spec.stageSize = stageSize;
    understood.stagePosition = true;
  }
  if (screen) {
    spec.screen = true;
    understood.screen = true;
  }
  if (auctionArea) {
    spec.auctionArea = true;
    understood.auctionArea = true;
  }
  if (entrancePosition !== null) {
    spec.entrancePosition = entrancePosition;
    understood.entrancePosition = true;
  }
  if (vipNames.length > 0) spec.vipNames = vipNames;
  // When the host named round tables but said nothing about long
  // ones, the long-table default must NOT leak in: the standard
  // hall's 2 long tables only fit beside 8 round tables or fewer,
  // so a host who asked for 10 round tables would get a hall the
  // generator refuses to draw. Long tables are assumed ONLY when
  // the host said nothing about tables at all.
  if (understood.roundTables && !understood.longTables) {
    spec.longTables = 0;
  }
  // v2.28, the mirror rule: the host named long tables (five or
  // more — a long-table hall) but said nothing about round ones.
  // The standard hall's 8 round tables do not belong in a
  // long-table hall: five long tables beside 8 round tables would
  // stack three high on the sides, and the photo hall (8 long
  // tables, no rounds) would come back with 8 round tables the host
  // never asked for. Four or fewer long tables keep the standard
  // hall's rounds — that IS the standard hall.
  if (understood.longTables && !understood.roundTables && spec.longTables > 4) {
    spec.roundTables = 0;
    // A long-table hall's empty centre is an aisle, not a dance
    // floor — the default (on) would draw a dance-floor zone down
    // the middle of the photo hall. Off unless the host asked for
    // one ("with a dance floor" still turns it on).
    if (!understood.danceFloor) spec.danceFloor = false;
  }
  // VIP tables are round tables. If the rounds went away (mirror
  // rule above) there is nothing to make VIP — and if the host
  // never mentioned VIP at all, the default 2 must not exceed the
  // rounds that are actually there ("1 round table" with the
  // default 2 VIP tables would be refused as "more VIP tables
  // than round tables"). An EXPLICIT VIP count that exceeds the
  // rounds is left alone: the review screen shows the
  // contradiction and the host fixes it.
  if (!understood.vipTables) {
    spec.vipTables = Math.min(spec.vipTables, spec.roundTables);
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

  const capacityNote = capacityNoteFor(spec, guestCount);

  return { spec, understood, unparsed, guestCount, stageMentioned, contradictions, capacityNote, unsupported };
}

/** Total seats a spec draws (round + square + oval + long). */
export function hallSpecSeatTotal(spec: HallSpec): number {
  const round = spec.tableGroups
    ? spec.tableGroups.reduce((n, g) => n + g.count * g.seats, 0)
    : spec.roundTables * spec.seatsPerRound;
  const square = (spec.squareTables ?? 0) * (spec.seatsPerSquare ?? 8);
  const oval = (spec.ovalTables ?? 0) * (spec.seatsPerOval ?? 10);
  const head = spec.headTable ? spec.headTableSeats ?? 12 : 0;
  return round + square + oval + spec.longTables * spec.seatsPerLong + head;
}

/**
 * v2.6 (P1-1): capacity vs the mentioned guest count, for the review
 * screen. Null when they agree (within 10%) or no guest count was
 * mentioned — the mismatch is the host's most expensive mistake.
 */
export function capacityNoteFor(spec: HallSpec, guestCount: number | null): string | null {
  if (guestCount === null) return null;
  const seats = hallSpecSeatTotal(spec);
  if (seats === 0) return null;
  if (guestCount > seats * 1.1) {
    return `Your tables seat ${seats} — you mentioned ${guestCount} guests. Add tables or seats per table.`;
  }
  if (guestCount < seats * 0.6) {
    return `Your tables seat ${seats} — you mentioned only ${guestCount} guests. Fewer tables would fit the room better.`;
  }
  return null;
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
