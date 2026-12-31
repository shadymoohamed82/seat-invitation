/**
 * Guest filter/search logic — Details Wave 2, slice D-a (Screen F).
 *
 * Pure leaf, client-safe: it lives in src/lib/shared (feature
 * boundaries D-4-2 — a leaf a client component needs never sits
 * behind the guests server barrel) and is re-exported from
 * src/features/guests/index.ts for server/test callers. The filter
 * bar UI (next slice) imports this file by its shared path.
 *
 * No search library (creative-resources research 2026-12-12, slice 1):
 * at 100–300 already-loaded rows the hard part is Arabic orthographic
 * folding + phone formats, which no candidate library does; fuzzy
 * ranking (Fuse) is the wrong default when bulk actions act on what
 * is shown. Matching is deterministic tiers, re-implemented here:
 * exact > word-prefix > substring > all-tokens > hamza-loose, with a
 * one-edit fallback ONLY when nothing matches literally.
 *
 * Invariants pinned by tests/guest-filter.test.ts:
 * - Status chips are a partition: every guest lands in exactly one
 *   bucket, so chip counts sum to All. "Needs approval" is the
 *   dashboard's own definition (general link + not approved — no
 *   code path writes PENDING_APPROVAL) and takes precedence over
 *   "awaiting", which is what keeps the partition honest.
 * - The filter opens on All (DEFAULT_GUEST_FILTER).
 * - Meal/table/group options exist only when the data does:
 *   seatless (hasHall false / no seats) hides table, no-meal
 *   (mealOptions []) hides meal — stale guest values never resurrect
 *   a hidden filter.
 * - Search folds ة/ه, ي/ى, hamza-on-alef, diacritics, tatweel,
 *   Persian ی/ک, Arabic-Indic digits, Latin diacritics/case; phone
 *   search forgives +20 / 0020 / leading 0 / spaces / partials.
 *   Displayed names are never altered — folding is a search key only.
 */
import type { GuestStatus } from "@/lib/types";
import { normaliseDigits } from "./normalise-digits";
import { isWaitingApproval } from "./host-needs";

/** The fields filtering/search reads. GuestView satisfies this. */
export interface FilterableGuest {
  name: string;
  phone: string | null;
  group: string | null;
  meal: string | null;
  status: GuestStatus;
  source: "private" | "general" | "walkin";
  approved: boolean;
  seats: readonly { tableLabel: string }[];
}

export type GuestStatusBucket =
  | "awaiting"
  | "confirmed"
  | "declined"
  | "arrived"
  | "needs-approval";

export type GuestStatusFilter = "all" | GuestStatusBucket;

/** Chip order on Screen F. Labels live in the i18n dictionary (UI slice). */
export const GUEST_STATUS_FILTERS: readonly GuestStatusFilter[] = [
  "all",
  "awaiting",
  "confirmed",
  "declined",
  "arrived",
  "needs-approval",
];

export interface GuestFilter {
  query: string;
  status: GuestStatusFilter;
  /** Exact meal name as stored, or null for any. */
  meal: string | null;
  /** Table label as seated, or null for any. */
  table: string | null;
  group: string | null;
}

/** Opens on All — no query, no chip, no secondary filter. */
export const DEFAULT_GUEST_FILTER: GuestFilter = {
  query: "",
  status: "all",
  meal: null,
  table: null,
  group: null,
};

export function isGuestFilterActive(filter: GuestFilter): boolean {
  return (
    filter.query.trim() !== "" ||
    filter.status !== "all" ||
    filter.meal !== null ||
    filter.table !== null ||
    filter.group !== null
  );
}

/** The one bucket a guest belongs to — the partition behind the chips. */
export function guestStatusBucket(guest: FilterableGuest): GuestStatusBucket {
  if (isWaitingApproval(guest)) return "needs-approval";
  switch (guest.status) {
    case "CONFIRMED":
      return "confirmed";
    case "DECLINED":
      return "declined";
    case "ARRIVED":
      return "arrived";
    default:
      return "awaiting";
  }
}

export type GuestStatusCounts = Record<GuestStatusFilter, number>;

/** Chip counts from the full guest set; buckets sum to `all`. */
export function guestStatusCounts(
  guests: readonly FilterableGuest[],
): GuestStatusCounts {
  const counts: GuestStatusCounts = {
    all: guests.length,
    awaiting: 0,
    confirmed: 0,
    declined: 0,
    arrived: 0,
    "needs-approval": 0,
  };
  for (const guest of guests) counts[guestStatusBucket(guest)] += 1;
  return counts;
}

/* --- Search folding                                                      --- */

const TASHKEEL = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_AND_INVISIBLE = /[\u0640\u200C\u200D\u200E\u200F\uFEFF]/g;
const ALEF_FORMS = /[\u0623\u0625\u0622\u0671]/g; // أ إ آ ٱ
const EXTENDED_ARABIC_DIGITS = /[\u06F0-\u06F9]/g; // Persian digits ۰-۹
const LATIN_MARKS = /[\u0300-\u036F]/g;
const NON_WORD = /[^\p{L}\p{N}\s]+/gu;

/**
 * The one search-key folding (Lucene/CAMeL rule set + digits/phone
 * extensions, per research slice 1 §2.1). Applied identically to the
 * query and to each searchable field. Never applied to display text.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(EXTENDED_ARABIC_DIGITS, (d) =>
      String(d.charCodeAt(0) - 0x06f0),
    )
    .replace(TASHKEEL, "")
    .replace(TATWEEL_AND_INVISIBLE, "")
    .replace(ALEF_FORMS, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ی/g, "ي") // Persian yeh (Gulf/Iraqi keyboards)
    .replace(/ک/g, "ك") // Persian kaf
    .normalize("NFD")
    .replace(LATIN_MARKS, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(NON_WORD, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((word) => normaliseDigits(word))
    .join(" ");
}

/** Hamza-seat-loose variant: مسؤول/مسئول/مسوول find each other, ranked last. */
function looseSearchText(normalized: string): string {
  return normalized.replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ء/g, "");
}

function phoneDigits(text: string): string {
  return normaliseDigits(
    text.replace(EXTENDED_ARABIC_DIGITS, (d) =>
      String(d.charCodeAt(0) - 0x06f0),
    ),
  ).replace(/\D/g, "");
}

/** Digit forms a phone may be typed/stored in: full, no-00, no-trunk-0. */
function phoneForms(digits: string): string[] {
  const forms = [digits];
  if (digits.startsWith("00")) forms.push(digits.slice(2));
  if (digits.startsWith("0")) forms.push(digits.slice(1));
  return forms;
}

function phoneMatches(queryDigits: string, storedPhone: string | null): boolean {
  if (!storedPhone || queryDigits.length < 3) return false;
  const stored = phoneDigits(storedPhone);
  if (stored.length < 3) return false;
  for (const q of phoneForms(queryDigits)) {
    if (q.length < 3) continue;
    for (const s of phoneForms(stored)) {
      if (s.includes(q)) return true;
      // Typed international, stored local: the stored national number
      // is a suffix of the typed digits.
      if (s.length >= 7 && q.endsWith(s)) return true;
    }
  }
  return false;
}

/* --- Query parsing + matching                                            --- */

interface ParsedQuery {
  textTokens: string[];
  /** Merged digit run (phone fragment), or null. */
  phoneToken: string | null;
}

function parseQuery(query: string): ParsedQuery {
  const normalized = normalizeSearchText(query);
  if (normalized === "") return { textTokens: [], phoneToken: null };
  const textTokens: string[] = [];
  let phoneToken: string | null = null;
  let digitRun = "";
  const flushRun = () => {
    if (digitRun.length >= 4) phoneToken = (phoneToken ?? "") + digitRun;
    else if (digitRun !== "") textTokens.push(digitRun);
    digitRun = "";
  };
  for (const token of normalized.split(" ")) {
    if (/^\d+$/.test(token)) digitRun += token;
    else {
      flushRun();
      textTokens.push(token);
    }
  }
  flushRun();
  // A lone 3-digit run is a phone fragment ("123" of a number), not a
  // table number, when there is no other text to anchor it.
  if (phoneToken === null && textTokens.length === 1 && /^\d{3}$/.test(textTokens[0])) {
    return { textTokens: [], phoneToken: textTokens[0] };
  }
  return { textTokens, phoneToken };
}

function searchableFields(guest: FilterableGuest): string[] {
  const fields = [guest.name, guest.group ?? "", guest.meal ?? ""];
  for (const seat of guest.seats) fields.push(seat.tableLabel);
  return fields.map(normalizeSearchText).filter((f) => f !== "");
}

/**
 * Match tier for one guest, lower is better; null = no match.
 * 0 exact name · 1 name word-prefix / phone suffix · 2 name substring
 * 3 any field · 4 hamza-loose only.
 */
function matchTier(guest: FilterableGuest, parsed: ParsedQuery): number | null {
  const fields = searchableFields(guest);
  const name = fields[0] ?? "";
  const looseFields = fields.map(looseSearchText);
  let tier = 0;
  if (parsed.phoneToken !== null) {
    if (!phoneMatches(parsed.phoneToken, guest.phone)) return null;
    tier = Math.max(tier, 1);
  }
  for (const token of parsed.textTokens) {
    if (name === token) continue;
    if (name.split(" ").some((word) => word.startsWith(token))) {
      tier = Math.max(tier, 1);
    } else if (name.includes(token)) {
      tier = Math.max(tier, 2);
    } else if (fields.some((f) => f.includes(token))) {
      tier = Math.max(tier, 3);
    } else if (looseFields.some((f) => f.includes(looseSearchText(token)))) {
      tier = Math.max(tier, 4);
    } else {
      return null;
    }
  }
  return tier;
}

/** Bounded one-edit check for the zero-results fallback. */
function withinOneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function oneEditFallback<T extends FilterableGuest>(
  guests: readonly T[],
  parsed: ParsedQuery,
): T[] {
  if (parsed.phoneToken !== null || parsed.textTokens.length !== 1) return [];
  const token = parsed.textTokens[0];
  if (token.length < 4) return [];
  return guests.filter((guest) =>
    normalizeSearchText(guest.name)
      .split(" ")
      .some((word) => withinOneEdit(token, word)),
  );
}

/**
 * Folded name search for surfaces whose rows are not FilterableGuest
 * (door online/offline lists, seating-rules picker). Same one
 * folding as the organizer filter, so فاطمه finds فاطمة everywhere.
 * Literal = every query token inside the folded name. The one-edit
 * fallback runs ONLY when nothing matched literally and the caller
 * opted in (door: a misspelling must not strand a guest in the
 * queue; the human still picks the row — search never checks
 * anyone in). Empty query matches nothing.
 */
export function searchNamesFolded<T>(
  items: readonly T[],
  query: string,
  nameOf: (item: T) => string,
  opts: { oneEdit?: boolean } = {},
): T[] {
  const tokens = normalizeSearchText(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return [];
  const literal = items.filter((item) => {
    const name = normalizeSearchText(nameOf(item));
    return tokens.every((token) => name.includes(token));
  });
  if (literal.length > 0 || !opts.oneEdit) return literal;
  if (tokens.length !== 1 || tokens[0].length < 4) return [];
  return items.filter((item) =>
    normalizeSearchText(nameOf(item))
      .split(" ")
      .some((word) => withinOneEdit(tokens[0], word)),
  );
}

/* --- Filtering                                                           --- */

function valueMatches(value: string | null, wanted: string | null): boolean {
  if (wanted === null) return true;
  if (value === null) return false;
  return normalizeSearchText(value) === normalizeSearchText(wanted);
}

function matchesDimensions(
  guest: FilterableGuest,
  filter: GuestFilter,
): boolean {
  if (filter.status !== "all" && guestStatusBucket(guest) !== filter.status) {
    return false;
  }
  if (!valueMatches(guest.meal, filter.meal)) return false;
  if (!valueMatches(guest.group, filter.group)) return false;
  if (
    filter.table !== null &&
    !guest.seats.some((seat) => valueMatches(seat.tableLabel, filter.table))
  ) {
    return false;
  }
  return true;
}

/**
 * The filtered guest list. Without a query the input order is kept
 * exactly; with a query matches are ranked by tier, ties keep input
 * order (stable, deterministic — bulk acts on what is shown).
 */
export function filterGuests<T extends FilterableGuest>(
  guests: readonly T[],
  filter: GuestFilter,
): T[] {
  const inScope = guests.filter((guest) => matchesDimensions(guest, filter));
  const parsed = parseQuery(filter.query);
  if (parsed.textTokens.length === 0 && parsed.phoneToken === null) {
    return inScope;
  }
  const ranked: { guest: T; tier: number; index: number }[] = [];
  inScope.forEach((guest, index) => {
    const tier = matchTier(guest, parsed);
    if (tier !== null) ranked.push({ guest, tier, index });
  });
  if (ranked.length === 0) return oneEditFallback(inScope, parsed);
  ranked.sort((a, b) => a.tier - b.tier || a.index - b.index);
  return ranked.map((entry) => entry.guest);
}

/* --- Secondary filter options (meal / table / group)                     --- */

export interface GuestFilterOption {
  value: string;
  /** Guests this option would show, other filters applied (faceted). */
  count: number;
}

export interface GuestFilterOptions {
  /** Null = hide the filter entirely (no such data on this event). */
  meals: GuestFilterOption[] | null;
  tables: GuestFilterOption[] | null;
  groups: GuestFilterOption[] | null;
}

export interface GuestFilterContext {
  /** The event's meal options; [] = no-meal event (hide meal filter). */
  mealOptions?: readonly string[];
  /** False = seatless event (hide table filter). */
  hasHall?: boolean;
}

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function facetedOptions<T extends FilterableGuest>(
  guests: readonly T[],
  filter: GuestFilter,
  dimension: "meal" | "table" | "group",
  values: string[],
  valuesOf: (guest: T) => (string | null)[],
): GuestFilterOption[] {
  const cleared: GuestFilter = { ...filter, [dimension]: null };
  const inScope = filterGuests(guests, cleared);
  return values.map((value) => ({
    value,
    count: inScope.filter((guest) =>
      valuesOf(guest).some((v) => valueMatches(v, value)),
    ).length,
  }));
}

function distinctSorted(values: (string | null)[]): string[] {
  const seen = new Map<string, string>();
  for (const value of values) {
    if (value === null || value.trim() === "") continue;
    const key = normalizeSearchText(value);
    if (!seen.has(key)) seen.set(key, value);
  }
  return [...seen.values()].sort((a, b) => naturalCollator.compare(a, b));
}

/**
 * Options for the second filter row. A dimension is null (hidden)
 * when the event has no such data — seatless hides table, no-meal
 * hides meal, no groups hides group — never an empty dropdown.
 * Counts are faceted: each option counts what picking it would show
 * under the current query/status/other filters, so a count never
 * disagrees with the list it produces.
 */
export function guestFilterOptions<T extends FilterableGuest>(
  guests: readonly T[],
  filter: GuestFilter = DEFAULT_GUEST_FILTER,
  context: GuestFilterContext = {},
): GuestFilterOptions {
  const mealValues =
    context.mealOptions !== undefined
      ? [...context.mealOptions]
      : distinctSorted(guests.map((g) => g.meal));
  const tableValues =
    context.hasHall === false
      ? []
      : distinctSorted(guests.flatMap((g) => g.seats.map((s) => s.tableLabel)));
  const groupValues = distinctSorted(guests.map((g) => g.group));
  return {
    meals:
      mealValues.length === 0
        ? null
        : facetedOptions(guests, filter, "meal", mealValues, (g) => [g.meal]),
    tables:
      tableValues.length === 0
        ? null
        : facetedOptions(guests, filter, "table", tableValues, (g) =>
            g.seats.map((s) => s.tableLabel),
          ),
    groups:
      groupValues.length === 0
        ? null
        : facetedOptions(guests, filter, "group", groupValues, (g) => [g.group]),
  };
}

/* --- URL state                                                           --- */

/**
 * URL params for the filter (q/status/meal/table/group). Defaults are
 * omitted, so the plain guest list URL stays clean and opens on All.
 * Note for the UI slice: `q` may hold a phone fragment the host
 * typed — keep it out of logs and analytics.
 */
export function encodeGuestFilterParams(filter: GuestFilter): string {
  const params = new URLSearchParams();
  if (filter.query.trim() !== "") params.set("q", filter.query.trim());
  if (filter.status !== "all") params.set("status", filter.status);
  if (filter.meal !== null) params.set("meal", filter.meal);
  if (filter.table !== null) params.set("table", filter.table);
  if (filter.group !== null) params.set("group", filter.group);
  return params.toString();
}

const MAX_PARAM_LENGTH = 120;

function cleanParam(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim().slice(0, MAX_PARAM_LENGTH);
  return trimmed === "" ? null : trimmed;
}

/** Decode hand-typed/bookmarked params; anything invalid falls to All. */
export function decodeGuestFilterParams(
  input:
    | string
    | URLSearchParams
    | Record<string, string | string[] | undefined>,
): GuestFilter {
  const get = (key: string): string | null => {
    if (typeof input === "string") return new URLSearchParams(input).get(key);
    if (input instanceof URLSearchParams) return input.get(key);
    const value = input[key];
    return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
  };
  const status = cleanParam(get("status"));
  return {
    query: cleanParam(get("q")) ?? "",
    status: (GUEST_STATUS_FILTERS as readonly string[]).includes(status ?? "")
      ? (status as GuestStatusFilter)
      : "all",
    meal: cleanParam(get("meal")),
    table: cleanParam(get("table")),
    group: cleanParam(get("group")),
  };
}
