/**
 * Venue-parsing scan steps: one named step per clause type (round /
 * group / head / stage / screen / entrance / long / square / oval /
 * VIP / dance floor / guest count), each claiming spans and filling
 * candidate lists on the shared ParseState. Extracted verbatim from
 * venue-parsing.ts (check7 slice A, file-size ratchet). The call
 * order in parseVenueDescription IS the original scan order — the
 * order is behaviour, do not reorder the steps there.
 */
import type { EntrancePosition, StagePosition } from "./venue-parsing-spec";
import {
  AR_WORD_ALT,
  WORD_ALT,
  WORD_NUMBERS,
  markSpan,
  scanInto,
  wordToNumber,
  type Candidate,
  type ParseState,
} from "./venue-parsing-words";

/** --- Round tables (digits, word numbers, "of N" seats) ---------- */
// A count followed by VIP ("2 tables VIP", "2 طاولة VIP") is a VIP
// count, not a total — the lookaheads keep it out of this list.
// (\b after tables? stops the regex backtracking to "table" and
// dodging the lookahead.)
export function scanRoundTables(state: ParseState): void {
  scanInto(state, /(\d+)\s*round\s+tables?\b(?!\s*vip)/g, state.roundTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*طاولة\s*مدورة(?!\s*ل{0,2}vip)/g, state.roundTables, (m) => Number(m[1]));
  // "10 tables" / "10 طاولة" with no kind word → round (the common case).
  scanInto(state, /(\d+)\s*tables?\b(?!\s*of\s+\d+\s*long)(?!\s*vip)/g, state.roundTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*طاولة(?!\s*طويلة)(?!\s*مربعة)(?!\s*بيضاوية)(?!\s*ل{0,2}vip)/g, state.roundTables, (m) => Number(m[1]));
  // v2.5 (B): "كل" means "each table" — "كل طاولة ٨ كراسي" is 8
  // seats per table, and a bare "كل طاولة" is at least used text,
  // never "we didn't understand this part".
  scanInto(state, /كل طاولة\s*(\d+)\s*كرسي/g, state.seatsPerRound, (m) => Number(m[1]));
  scanInto(state, /كل طاولة/g, state.seatsPerRound, () => null);
  // Dual form, no digit: "ترابيزتين" = 2 tables — only when no
  // numbered count was given (a number always beats the dual), and
  // not when it is a VIP count ("ترابيزتين للضيوف المهمين").
  if (state.roundTables.length === 0) scanInto(state, /طاولتين(?!\s*ل{0,2}vip)/g, state.roundTables, () => 2);
  // "10 tables of 8" — the second number is seats per round table.
  scanInto(state, /(\d+)\s*(?:round\s+)?tables?\s+of\s+(\d+)/g, state.seatsPerRound, (m) => Number(m[2]));
  scanInto(state, /(\d+)\s*طاولة\s*(?:مدورة\s*)?كل واحدة\s*(\d+)\s*كرسي/g, state.seatsPerRound, (m) => Number(m[2]));
  scanInto(state, /(\d+)\s*(?:seats?|chairs?)\s*(?:each|per\s+table|on\s+each)/g, state.seatsPerRound, (m) => Number(m[1]));
  // "12 tables 10 chairs" / "12 طاولة 10 كراسي" — the bare number
  // after the tables is the per-table seat count.
  scanInto(state, /tables?\s+(\d+)\s*(?:seats?|chairs?)/g, state.seatsPerRound, (m) => Number(m[1]));
  scanInto(state, /طاولة\s*(\d+)\s*كرسي/g, state.seatsPerRound, (m) => Number(m[1]));
  scanInto(state, /كل واحدة\s*(\d+)\s*كرسي/g, state.seatsPerRound, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*كرسي\s*لكل طاولة/g, state.seatsPerRound, (m) => Number(m[1]));
  // --- Word numbers to twenty (v2.6, P1-1) ------------------------
  // "Twelve tables of ten" is a natural sentence and it used to not
  // parse at all (word numbers stopped at four). Both languages.
  scanInto(state, new RegExp(`(${WORD_ALT})\\s*round\\s+tables?\\b`, "g"), state.roundTables, (m) => wordToNumber(m[1]));
  scanInto(state, new RegExp(`(${WORD_ALT})\\s*tables?\\b`, "g"), state.roundTables, (m) => wordToNumber(m[1]));
  scanInto(state, new RegExp(`(${WORD_ALT})\\s*tables?\\s+of\\s+(\\d+)`, "g"), state.seatsPerRound, (m) => Number(m[2]));
  scanInto(state, new RegExp(`(${AR_WORD_ALT})\\s*طاولة`, "g"), state.roundTables, (m) => wordToNumber(m[1]));
  scanInto(state, new RegExp(`(${AR_WORD_ALT})\\s*طاولة\\s*(?:مدورة\\s*)?كل واحدة\\s*(\\d+)\\s*كرسي`, "g"), state.seatsPerRound, (m) => Number(m[2]));
}

/** --- Table groups: mixed sizes (v2.6, P1-1) --------------------- */
// "Six tables of 8 and four tables of 10" — a list of (count,
// seats) pairs. Each "N tables of M" phrase is one group; the
// scalar fields above stay the summary (total tables / first
// group's seats) so older readers keep working.
export function collectTableGroups(state: ParseState): void {
  const { text } = state;
  {
    const re = /(\d+)\s*(?:round\s+)?tables?\s+of\s+(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      markSpan(state, m);
      state.groupPairs.push({ count: Number(m[1]), seats: Number(m[2]) });
    }
  }
  {
    const re = new RegExp(`(${WORD_ALT})\\s*tables?\\s+of\\s+(\\d+)`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const n = wordToNumber(m[1]);
      if (n !== null) state.groupPairs.push({ count: n, seats: Number(m[2]) });
    }
  }
  {
    const re = /(\d+)\s*طاولة\s*(?:مدورة\s*)?كل واحدة\s*(\d+)\s*كرسي/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      state.groupPairs.push({ count: Number(m[1]), seats: Number(m[2]) });
    }
  }
  collectArabicTableGroups(state);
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
function collectArabicTableGroups(state: ParseState): void {
  const re = new RegExp(
    `(?:(\\d+)|و?(${AR_WORD_ALT}))\\s*طاولة\\s*(?:مدورة\\s*)?(?:(\\d+)|(${AR_WORD_ALT}))(?:\\s*كرسي)?`,
    "g",
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(state.text)) !== null) {
    markSpan(state, m);
    const count = m[1] !== undefined ? Number(m[1]) : wordToNumber(m[2]);
    const seats = m[3] !== undefined ? Number(m[3]) : wordToNumber(m[4]);
    if (count !== null && seats !== null) state.groupPairs.push({ count, seats });
  }
}

/** --- Head table, stage, screen, auction, entrance (v2.6, P1-1) -- */
// These are the features that make a hall THAT hall. Each is a
// spec field now — the generator places them as first-class
// geometry, not labels — and the review screen states where each
// one was placed.
export function parseHeadTable(state: ParseState): void {
  const { text } = state;
  const re = /(?:head\s+table|طاولة رئيسية)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    markSpan(state, m);
    state.headTable = true;
  }
  const seatsRe = /(?:head\s+table|طاولة رئيسية)[^,.;]{0,24}?(\d+)/g;
  let sm: RegExpExecArray | null;
  while ((sm = seatsRe.exec(text)) !== null) state.headTableSeats = Number(sm[1]);
}

export function parseStage(state: ParseState): void {
  const { text } = state;
  const posRe = /stage\s+(?:on\s+the\s+)?(left|right|front|back)/g;
  let m: RegExpExecArray | null;
  while ((m = posRe.exec(text)) !== null) {
    markSpan(state, m);
    state.stagePosition = m[1] as StagePosition;
  }
  if (/مسرح\s+على\s+اليسار/.test(text)) state.stagePosition = "left";
  if (/مسرح\s+على\s+اليمين/.test(text)) state.stagePosition = "right";
  if (/مسرح\s+في\s+الأمام/.test(text)) state.stagePosition = "front";
  if (/مسرح\s+في\s+الخلف/.test(text)) state.stagePosition = "back";
  // The size only counts when the stage's place is stated too
  // ("a large stage on the left") or the sentence says what it IS
  // ("the stage is large") — a bare "large stage" in atmospheric
  // text ("a cozy hall with a large stage") is not an instruction.
  if (state.stagePosition !== null || /\bstage\s+is\s+(?:large|wide|big|small)\b/.test(text)) {
    if (/\b(?:large|wide|big)\s+stage\b/.test(text) || /\bstage\s+is\s+(?:large|wide|big)\b/.test(text)) state.stageSize = "large";
    else if (/\bsmall\s+stage\b/.test(text) || /\bstage\s+is\s+small\b/.test(text)) state.stageSize = "small";
  }
  // A bare stage mention ("a large stage") is NOT a position — it
  // stays stageMentioned only, and the spec keeps the default
  // (front, assumed). Only an explicit position sets the field.
}

export function parseScreenAndAuction(state: ParseState): void {
  const { text } = state;
  {
    // "screen area" is one phrase — the zone noun consumes the
    // trailing "area", or the review says "We didn't use this part:
    // area" while the screen IS drawn (same wart as "auction area").
    const re = /\bscreen(?:\s+areas?)?\b|شاشة/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      markSpan(state, m);
      state.screen = true;
    }
  }
  {
    // "auction area" / "منطقة مزاد" is one phrase — same rule as
    // the screen above: the consumed phrase leaves no stray word
    // in `unparsed`.
    const re = /\bauction(?:\s+areas?)?\b|(?:منطقة\s+)?مزاد/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      markSpan(state, m);
      state.auctionArea = true;
    }
  }
}

export function parseEntrance(state: ParseState): void {
  const { text } = state;
  const posRe = /entrance\s+(?:on\s+the\s+)?(left|right|centre|center|back)/g;
  let m: RegExpExecArray | null;
  while ((m = posRe.exec(text)) !== null) {
    markSpan(state, m);
    state.entrancePosition = (m[1] === "center" ? "centre" : m[1]) as EntrancePosition;
  }
  if (/المدخل\s+على\s+اليسار/.test(text)) state.entrancePosition = "left";
  if (/المدخل\s+على\s+اليمين/.test(text)) state.entrancePosition = "right";
  if (/المدخل\s+في\s+الخلف/.test(text)) state.entrancePosition = "back";
}

// VIP table names ("the sponsor table for Acme") — optional names
// in order, shown to the guest and signed off by the host.
export function parseVipNames(state: ParseState): void {
  const re = /(?:sponsor\s+table|vip\s+table)\s+(?:for|named)\s+([A-Za-z][A-Za-z0-9 .&-]{1,30})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(state.text)) !== null) state.vipNames.push(m[1].trim());
}

/** --- Unsupported, named honestly (v2.6, P1-1) -------------------- */
export function parseUnsupported(state: ParseState): void {
  const { text } = state;
  if (/\btwo\s+rooms?\b/.test(text) || /قاعتين|غرفتين/.test(text)) {
    state.unsupported.push("two rooms — this version draws one room; pick the main room");
  }
  if (/\boutdoor\b/.test(text) || /في الهواء الطلق|تحت الشجر|under\s+the\s+trees/.test(text)) {
    state.unsupported.push("outdoor area — this version draws an indoor hall; the Garden hall type covers outdoor layouts");
  }
  if (/\bsecond\s+floor\b/.test(text) || /دور ثان/.test(text)) {
    state.unsupported.push("a second floor — this version draws one floor");
  }
}

/** --- Long tables -------------------------------------------------- */
export function parseLongTables(state: ParseState): void {
  scanInto(state, /(\d+)\s*long\s+tables?\s+of\s+(\d+)/g, state.longTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*long\s+tables?/g, state.longTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*طاولة\s*طويلة/g, state.longTables, (m) => Number(m[1]));
  // "a long table" / "طاولة طويلة" with no number → 1 long table —
  // only when no numbered count was given.
  if (state.longTables.length === 0) {
    scanInto(state, /\blong\s+table\b/g, state.longTables, () => 1);
    scanInto(state, /طاولة\s*طويلة/g, state.longTables, () => 1);
  }
  scanInto(state, /(\d+)\s*long\s+tables?\s+of\s+(\d+)/g, state.seatsPerLong, (m) => Number(m[2]));
  scanInto(state, /(\d+)\s*طاولة\s*طويلة\s*(\d+)\s*كرسي/g, state.seatsPerLong, (m) => Number(m[2]));
  scanInto(state, /طاولة\s*طويلة\s*(\d+)\s*كرسي/g, state.seatsPerLong, (m) => Number(m[1]));
}

/** --- Square + oval tables (v2.28) -------------------------------- */
export function parseSquareOvalTables(state: ParseState): void {
  scanInto(state, /(\d+)\s*square\s+tables?\s+of\s+(\d+)/g, state.squareTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*square\s+tables?/g, state.squareTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*طاولة\s*مربعة/g, state.squareTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*square\s+tables?\s+of\s+(\d+)/g, state.seatsPerSquare, (m) => Number(m[2]));
  scanInto(state, /(\d+)\s*طاولة\s*مربعة\s*(\d+)\s*كرسي/g, state.seatsPerSquare, (m) => Number(m[2]));
  scanInto(state, /(\d+)\s*oval\s+tables?\s+of\s+(\d+)/g, state.ovalTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*oval\s+tables?/g, state.ovalTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*طاولة\s*بيضاوية/g, state.ovalTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*oval\s+tables?\s+of\s+(\d+)/g, state.seatsPerOval, (m) => Number(m[2]));
  scanInto(state, /(\d+)\s*طاولة\s*بيضاوية\s*(\d+)\s*كرسي/g, state.seatsPerOval, (m) => Number(m[2]));
}

/** --- Per-table chairs bound to the kind just named (v2.28) ------- */
// "8 long tables, 10 chairs each" used to set seatsPerRound (the
// generic "N chairs each" pattern) while seatsPerLong stayed at
// the 20 default — the photo hall came back as 8 long tables of
// 20. When a chairs phrase follows a long/square/oval mention
// within a clause, the chairs belong to THAT kind. The spans are
// kept so the generic round-seats candidates inside them can be
// dropped below instead of double-counting the same phrase.
export function bindKindSeats(state: ParseState): void {
  const bind = (re: RegExp, out: Candidate[]): void => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(state.text)) !== null) {
      markSpan(state, m);
      state.kindChairSpans.push([m.index, m.index + m[0].length]);
      out.push({ index: m.index, value: Number(m[1]) });
      if (m[0].length === 0) re.lastIndex++;
    }
  };
  bind(/long\s+tables?[^.;]{0,40}?(\d+)\s*(?:seats?|chairs?)/g, state.seatsPerLong);
  bind(/طاولة\s*طويلة[^.;]{0,40}?(\d+)\s*كرسي/g, state.seatsPerLong);
  bind(/square\s+tables?[^.;]{0,40}?(\d+)\s*(?:seats?|chairs?)/g, state.seatsPerSquare);
  bind(/طاولة\s*مربعة[^.;]{0,40}?(\d+)\s*كرسي/g, state.seatsPerSquare);
  bind(/oval\s+tables?[^.;]{0,40}?(\d+)\s*(?:seats?|chairs?)/g, state.seatsPerOval);
  bind(/طاولة\s*بيضاوية[^.;]{0,40}?(\d+)\s*كرسي/g, state.seatsPerOval);
  // A chairs number inside a kind-bound phrase is that kind's seats,
  // not the round tables' — drop it from the round candidates. (The
  // generic scans above already ran; filtering here is the one place
  // that sees both.)
  for (let i = state.seatsPerRound.length - 1; i >= 0; i--) {
    const idx = state.seatsPerRound[i].index;
    if (state.kindChairSpans.some(([s, e]) => idx >= s && idx < e)) {
      state.seatsPerRound.splice(i, 1);
    }
  }
}

/** --- VIP tables --------------------------------------------------- */
export function parseVipTables(state: ParseState): void {
  scanInto(state, /(\d+)\s*vip\s+tables?/g, state.vipTables, (m) => Number(m[1]));
  scanInto(state, /(\d+)\s*(?:round\s+)?tables?\s+vip/g, state.vipTables, (m) => Number(m[1]));
  scanInto(state, /(first\s+)?(one|two|three|four|\d+)\s+(?:round\s+)?tables?\s+vip/g, state.vipTables, (m) =>
    WORD_NUMBERS[m[2]] ?? Number(m[2]),
  );
  scanInto(state, /first\s+(?:round\s+)?tables?\s+vip/g, state.vipTables, () => 1);
  scanInto(state, /(\d+)\s*طاولة.*vip/g, state.vipTables, (m) => Number(m[1]));
  scanInto(state, /طاولتين\s*ل{0,2}vip/g, state.vipTables, () => 2);
  scanInto(state, /أول\s+طاولة\s*vip/g, state.vipTables, () => 1);
  scanInto(state, /أول\s+طاولتين\s*vip/g, state.vipTables, () => 2);
}

/** --- Dance floor -------------------------------------------------- */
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
export function parseDanceFloor(state: ParseState): void {
  scanInto(state, /(?<!no\s)(?<!without\s)(?<!without\sa\s)\bdance[-\s]?floor(?:\s+areas?)?\b/g, state.danceFloor, () => 1);
  scanInto(state, /(?<!بدون\s)ساحة/g, state.danceFloor, () => 1);
  scanInto(state, /no\s+dance[-\s]?floor(?:\s+areas?)?/g, state.danceFloor, () => 0);
  scanInto(state, /without\s+(?:a\s+)?dance[-\s]?floor(?:\s+areas?)?/g, state.danceFloor, () => 0);
  scanInto(state, /بدون\s+ساحة/g, state.danceFloor, () => 0);
}

/** --- Guest count (hint only — never invents tables) --------------- */
export function parseGuestCount(state: ParseState): void {
  const re = /(\d+)\s*(?:guests?|ضيف)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(state.text)) !== null) {
    markSpan(state, m);
    state.guestCount = Number(m[1]);
  }
}

/** --- Rows of chairs ------------------------------------------------
// Rows are not offered any more (the Cinema rows shape was
// removed): a rows description parses as nothing — no tables are
// invented from it, and the words surface in `unparsed` below so
// the host sees they were not used, instead of the review screen
// suggesting a card the host cannot pick. Nothing here marks the
// rows phrase as used. */
export function markStageMentions(state: ParseState): void {
  const { text } = state;
  state.stageMentioned = /\bstage\b/.test(text) || /مسرح/.test(text);
  if (state.stageMentioned) {
    for (const re of [/\bstage\b[^,.;]*/g, /مسرح[^,.;]*/g]) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) markSpan(state, m);
    }
  }
}
