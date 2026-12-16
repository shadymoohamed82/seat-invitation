/**
 * Venue-parsing resolution + the parseVenueDescription orchestrator:
 * candidates become a spec (last number wins, mirror rules, VIP
 * clamp), contradictions and the unparsed leftover are collected
 * honestly. Extracted verbatim from venue-parsing.ts (check7 slice
 * A, file-size ratchet); venue-parsing.ts re-exports
 * parseVenueDescription, so no importer changed.
 */
import { normaliseDigits } from "./normalise-digits";
import {
  DEFAULT_HALL_SPEC,
  MAX_VENUE_DESCRIPTION_CHARS,
  capacityNoteFor,
  type HallSpec,
  type HallSpecField,
  type ParsedVenueDescription,
  type TableGroup,
} from "./venue-parsing-spec";
import {
  FILLER,
  createParseState,
  lastCandidate,
  normaliseArabic,
  type Candidate,
  type ParseState,
} from "./venue-parsing-words";
import {
  bindKindSeats,
  collectTableGroups,
  markStageMentions,
  parseDanceFloor,
  parseEntrance,
  parseGuestCount,
  parseHeadTable,
  parseLongTables,
  parseScreenAndAuction,
  parseSquareOvalTables,
  parseStage,
  parseUnsupported,
  parseVipNames,
  parseVipTables,
  scanRoundTables,
} from "./venue-parsing-scans";

/** --- Resolution: candidates → spec -------------------------------- */
function applyCandidates(
  state: ParseState,
  spec: HallSpec,
  understood: Record<HallSpecField, boolean>,
): void {
  const apply = (field: HallSpecField, cands: Candidate[]) => {
    const v = lastCandidate(cands);
    if (v !== null) {
      (spec as unknown as Record<string, number | boolean>)[field] = v;
      understood[field] = true;
    }
  };
  apply("roundTables", state.roundTables);
  apply("seatsPerRound", state.seatsPerRound);
  apply("longTables", state.longTables);
  apply("seatsPerLong", state.seatsPerLong);
  apply("squareTables", state.squareTables);
  apply("seatsPerSquare", state.seatsPerSquare);
  apply("ovalTables", state.ovalTables);
  apply("seatsPerOval", state.seatsPerOval);
  apply("vipTables", state.vipTables);
}

// Table groups (v2.6): two or more distinct (count, seats) pairs
// replace the scalar summary — the generator draws the groups.
// A correction ("10 tables of 8, actually 12 tables of 10") is one
// field named twice, NOT two groups — the last number wins, and the
// contradiction flag says so. Groups need an explicit "and".
function resolveTableGroups(
  state: ParseState,
  spec: HallSpec,
  understood: Record<HallSpecField, boolean>,
): void {
  const isCorrection = /\bactually\b|\bno\s+wait\b|بل|يعني|بدل/.test(state.text);
  if (state.groupPairs.length >= 2 && !isCorrection) {
    const seen = new Map<string, TableGroup>();
    for (const p of state.groupPairs) seen.set(`${p.count}x${p.seats}`, p);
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
  if (!spec.tableGroups && state.groupPairs.length === 1 && !understood.seatsPerRound) {
    spec.seatsPerRound = state.groupPairs[0].seats;
    understood.seatsPerRound = true;
  }
}

// The feature fields the steps filled in, plus the two mirror rules
// that keep the default hall from leaking into a hall the host
// described differently (see the inline reasons — both are live
// fixes, not tidiness).
function applyFeatureFields(
  state: ParseState,
  spec: HallSpec,
  understood: Record<HallSpecField, boolean>,
): void {
  if (state.headTable) {
    spec.headTable = true;
    if (state.headTableSeats !== null) spec.headTableSeats = state.headTableSeats;
    understood.headTable = true;
  }
  if (state.stagePosition !== null) {
    spec.stagePosition = state.stagePosition;
    if (state.stageSize !== null) spec.stageSize = state.stageSize;
    understood.stagePosition = true;
  }
  if (state.screen) {
    spec.screen = true;
    understood.screen = true;
  }
  if (state.auctionArea) {
    spec.auctionArea = true;
    understood.auctionArea = true;
  }
  if (state.entrancePosition !== null) {
    spec.entrancePosition = state.entrancePosition;
    understood.entrancePosition = true;
  }
  if (state.vipNames.length > 0) spec.vipNames = state.vipNames;
  applyMirrorRules(state, spec, understood);
}

// The two mirror rules that keep the default hall from leaking into
// a hall the host described differently (both are live fixes, not
// tidiness), plus the VIP clamp and the dance-floor last-wins rule.
function applyMirrorRules(
  state: ParseState,
  spec: HallSpec,
  understood: Record<HallSpecField, boolean>,
): void {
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
  if (state.danceFloor.length > 0) {
    spec.danceFloor = lastCandidate(state.danceFloor) === 1;
    understood.danceFloor = true;
  }
  // "200 guests" with no table counts: the default spec stands, all
  // assumed — the review screen says the guest count was understood
  // but the tables were not.
}

// v2.6 (P1-1): contradictions — a field named twice with different
// numbers. Last wins (as before), but the review screen must flag
// it, so record the first and last values.
function collectContradictions(
  state: ParseState,
  spec: HallSpec,
): string[] {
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
  // Two groups name two counts and two seat numbers because they ARE
  // two groups — "6 tables of 8 and 4 tables of 10" is not the host
  // changing their mind, so flagging "you said 6, then 4 — we used
  // 4" misdescribes the hall. The round/seats contradiction only
  // fires when no groups formed (a real correction). Long and VIP
  // tables have no groups, so their flag always applies.
  if (!spec.tableGroups) {
    contradictionFor(state.roundTables, "Round tables");
    contradictionFor(state.seatsPerRound, "Seats per round table");
  }
  contradictionFor(state.longTables, "Long tables");
  contradictionFor(state.vipTables, "VIP tables");
  return contradictions;
}

/** --- Unparsed: whatever no pattern claimed ------------------------- */
function collectUnparsed(state: ParseState, raw: string): string {
  if (!raw) return "";
  const kept: string[] = [];
  let cursor = 0;
  const sorted = [...state.spans].sort((a, b) => a[0] - b[0]);
  for (const [s, e] of sorted) {
    if (s > cursor) kept.push(state.text.slice(cursor, s));
    cursor = Math.max(cursor, e);
  }
  if (cursor < state.text.length) kept.push(state.text.slice(cursor));
  let unparsed = kept
    .join(" ")
    .replace(/[.,;:!?،؛؟()"]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !FILLER.has(t) && !/^\d+$/.test(t))
    .join(" ")
    .trim();
  if (unparsed.length > 200) unparsed = unparsed.slice(0, 200).trim();
  return unparsed;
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
  const state = createParseState(text);
  // The call order below IS the original scan order — do not reorder:
  // kind-bound chairs filter the round-seat candidates collected
  // above them, and the last number wins per field.
  scanRoundTables(state);
  collectTableGroups(state);
  parseHeadTable(state);
  parseStage(state);
  parseScreenAndAuction(state);
  parseEntrance(state);
  parseVipNames(state);
  parseUnsupported(state);
  parseLongTables(state);
  parseSquareOvalTables(state);
  bindKindSeats(state);
  parseVipTables(state);
  parseDanceFloor(state);
  parseGuestCount(state);
  markStageMentions(state);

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
  applyCandidates(state, spec, understood);
  resolveTableGroups(state, spec, understood);
  const contradictions = collectContradictions(state, spec);
  applyFeatureFields(state, spec, understood);
  const unparsed = collectUnparsed(state, raw);
  const capacityNote = capacityNoteFor(spec, state.guestCount);

  return { spec, understood, unparsed, guestCount: state.guestCount, stageMentioned: state.stageMentioned, contradictions, capacityNote, unsupported: state.unsupported };
}
