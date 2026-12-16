/**
 * Create-flow draft persistence (clarity remainder, Slice B;
 * custom hall + photo, check3 Slice B).
 *
 * Leaving /events/new used to discard every choice — the exit note
 * had to say so. The choices now survive on THIS device only
 * (localStorage, never sent anywhere, no account, no automatic
 * anything): name, date, type, hall choice, meals, the three mode
 * dials, seating dial, design pick, invitation words, which
 * settings were hand-touched (so a type re-pick still respects
 * them after a restore), the custom-hall draft (description, hall
 * name, spec, parsed review, drawn/edited layout, notes, theme,
 * dance-floor fix) and the custom-hall photo.
 *
 * The photo is already downscaled on device before it reaches
 * form state (lib/photo: ≤1200px JPEG ≈150–250 KB, a data URL of
 * roughly 200–340k characters), so it fits localStorage honestly
 * under a hard cap (NEW_EVENT_DRAFT_PHOTO_MAX_CHARS). A photo over
 * the cap is NEVER silently dropped: the draft saves without it
 * and carries photoOmitted, so the restored notice asks the host
 * to add it again. The built-in venue photo needs no draft field:
 * it uploads to the venue on pick, and restore re-reads it from
 * the venue list.
 *
 * Still deliberately NOT persisted: template-carried settings,
 * vision confidence sources, and anything credential-shaped.
 * A draft older than 14 days, a malformed draft, or a draft from a
 * future version is dropped, never half-applied. Validation is
 * pure and total: parse returns a clean draft or null. Drafts
 * saved before the custom-hall/photo fields existed parse with
 * those fields absent — exactly as they were written.
 */
import type { TableSpec, VenueTheme } from "@/lib/types";
import type { GeneratedLayout } from "./layout-generation";
import type { EventTypeKey, MealDraft } from "./new-event-presets";
import type {
  HallSpec,
  HallSpecField,
  ParsedVenueDescription,
} from "./venue-parsing";
import type { WeddingDesignId } from "./wedding-design";

export const NEW_EVENT_DRAFT_KEY = "seat:new-event-draft:v1";
export const NEW_EVENT_DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
/** Hard cap for the persisted photo data URL, in characters
 *  (~675 KB of image). The upload path downscales to ≈150–250 KB,
 *  so a normal hall photo sits far under this; anything over it
 *  saves as photoOmitted instead of blowing the storage quota. */
export const NEW_EVENT_DRAFT_PHOTO_MAX_CHARS = 900_000;

const EVENT_TYPES: readonly EventTypeKey[] = [
  "annual-dinner", "wedding", "engagement", "katb-kitab", "henna",
  "birthday", "graduation", "baby-shower", "standing-reception",
  "conference", "open-house", "custom",
];
const DESIGN_IDS: readonly WeddingDesignId[] = [
  "arch-ivory", "garden-dusk", "quiet-line", "winter-arch",
];

/** The custom-hall builder state, as the form holds it. Transient
 *  bits (map-editor open, spec-error flag) are not part of it:
 *  a restored hall lands closed and clean, layout exactly as left. */
export interface CustomHallDraft {
  active: boolean;
  description: string;
  venueName: string;
  spec: HallSpec;
  parsed: ParsedVenueDescription | null;
  layout: TableSpec[] | null;
  notes: string[];
  theme: VenueTheme;
  danceFloorFix: GeneratedLayout["danceFloorFix"];
}

export interface NewEventDraft {
  savedAt: number;
  name: string;
  date: string;
  eventType: EventTypeKey;
  venueId: string;
  noHall: boolean;
  meals: MealDraft[];
  linkMode: "private" | "general";
  pickMode: "instant" | "approval";
  doorMode: "qr" | "name-list";
  seatingOff: boolean;
  handDesignId: WeddingDesignId | null;
  inviteText: string;
  touched: string[];
  /** Absent in drafts saved before check3; null = no custom hall. */
  customHall?: CustomHallDraft | null;
  /** The custom-hall photo data URL, or null. Absent pre-check3. */
  customPhoto?: string | null;
  /** True when a photo existed but was too large to keep — the
   *  restored notice asks for it again instead of losing it
   *  silently. Absent pre-check3. */
  photoOmitted?: boolean;
}

/** A draft worth keeping: the host actually wrote or chose
 *  something. Untouched defaults never create a draft, so a fresh
 *  visit that leaves immediately restores nothing. */
export function isMeaningfulDraft(
  d: Omit<NewEventDraft, "savedAt">,
): boolean {
  const hall = d.customHall;
  return (
    d.name.trim() !== "" ||
    d.date !== "" ||
    d.inviteText.trim() !== "" ||
    d.touched.length > 0 ||
    !!d.customPhoto ||
    d.photoOmitted === true ||
    (hall?.active === true &&
      (hall.description.trim() !== "" ||
        hall.venueName.trim() !== "" ||
        hall.layout !== null ||
        hall.parsed !== null))
  );
}

const PHOTO_DATA_URL =
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Decide what of the photo the draft may keep. Pure: the hook
 *  saves exactly this, so an oversize or non-photo value becomes
 *  an honest photoOmitted, never a silent loss or a quota crash. */
export function fitDraftPhoto(photo: string | null): {
  customPhoto: string | null;
  photoOmitted: boolean;
} {
  if (photo === null) return { customPhoto: null, photoOmitted: false };
  const fits =
    photo.length <= NEW_EVENT_DRAFT_PHOTO_MAX_CHARS &&
    PHOTO_DATA_URL.test(photo);
  return fits
    ? { customPhoto: photo, photoOmitted: false }
    : { customPhoto: null, photoOmitted: true };
}

type Obj = Record<string, unknown>;

function str(v: unknown, max: number): string | null {
  return typeof v === "string" && v.length <= max ? v : null;
}
function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : null;
}
function intIn(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max
    ? v
    : null;
}
function numIn(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max
    ? v
    : null;
}
function strList(v: unknown, maxItems: number, maxLen: number): string[] | null {
  if (!Array.isArray(v) || v.length > maxItems) return null;
  const out: string[] = [];
  for (const item of v) {
    const s = str(item, maxLen);
    if (s === null) return null;
    out.push(s);
  }
  return out;
}
/** Copy an optional field only when present, validated; false =
 *  present but invalid (the whole draft is then dropped). */
function opt<T>(
  o: Obj, key: string, parse: (v: unknown) => T | null, into: Obj,
): boolean {
  if (!(key in o)) return true;
  const v = parse(o[key]);
  if (v === null) return false;
  into[key] = v;
  return true;
}
const boolOrNull = (v: unknown): boolean | null =>
  typeof v === "boolean" ? v : null;

const SPEC_COUNTS = [
  "roundTables", "longTables", "vipTables", "squareTables", "ovalTables",
] as const;
const SPEC_SEATS = [
  "seatsPerRound", "seatsPerLong", "seatsPerSquare", "seatsPerOval",
  "headTableSeats",
] as const;
const SPEC_BOOLS = [
  "danceFloor", "headTable", "screen", "danceFloorClearing", "auctionArea",
] as const;

function parseTableGroups(v: unknown): HallSpec["tableGroups"] | null {
  if (v === null) return null;
  if (!Array.isArray(v) || v.length > 12) return null;
  const groups: { count: number; seats: number }[] = [];
  for (const g of v) {
    if (!g || typeof g !== "object") return null;
    const count = intIn((g as Obj).count, 0, 200);
    const seats = intIn((g as Obj).seats, 0, 60);
    if (count === null || seats === null) return null;
    groups.push({ count, seats });
  }
  return groups;
}

function parseHallSpec(v: unknown): HallSpec | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Obj;
  const spec: Obj = {};
  for (const k of ["roundTables", "seatsPerRound", "longTables",
    "seatsPerLong", "vipTables"] as const) {
    const n = intIn(o[k], 0, k.startsWith("seats") ? 60 : 200);
    if (n === null) return null;
    spec[k] = n;
  }
  if (typeof o.danceFloor !== "boolean") return null;
  spec.danceFloor = o.danceFloor;
  for (const k of SPEC_COUNTS) {
    if (k in spec) continue;
    if (!opt(o, k, (x) => intIn(x, 0, 200), spec)) return null;
  }
  for (const k of SPEC_SEATS) {
    if (k in spec) continue;
    if (!opt(o, k, (x) => intIn(x, 0, 60), spec)) return null;
  }
  for (const k of SPEC_BOOLS) {
    if (k in spec) continue;
    if (!opt(o, k, boolOrNull, spec)) return null;
  }
  // tableGroups may legitimately BE null — presence is the signal,
  // so it cannot ride the opt() null-means-invalid convention.
  if ("tableGroups" in o) {
    if (o.tableGroups !== null && parseTableGroups(o.tableGroups) === null) {
      return null;
    }
    spec.tableGroups = parseTableGroups(o.tableGroups);
  }
  if (!opt(o, "stagePosition",
    (x) => oneOf(x, ["front", "left", "right", "back"] as const), spec)) {
    return null;
  }
  if (!opt(o, "stageSize",
    (x) => oneOf(x, ["small", "large"] as const), spec)) return null;
  if (!opt(o, "entrancePosition",
    (x) => oneOf(x, ["centre", "left", "right", "back"] as const), spec)) {
    return null;
  }
  if (!opt(o, "vipNames", (x) => strList(x, 20, 60), spec)) return null;
  return spec as unknown as HallSpec;
}

const SPEC_FIELDS: readonly HallSpecField[] = [
  "roundTables", "seatsPerRound", "longTables", "seatsPerLong",
  "vipTables", "danceFloor", "tableGroups", "headTable",
  "stagePosition", "screen", "auctionArea", "entrancePosition",
  "squareTables", "seatsPerSquare", "ovalTables", "seatsPerOval",
];

function parseParsed(v: unknown): ParsedVenueDescription | null {
  if (v === null) return null;
  if (!v || typeof v !== "object") return null;
  const o = v as Obj;
  const spec = parseHallSpec(o.spec);
  const unparsed = str(o.unparsed, 2000);
  const contradictions = strList(o.contradictions, 12, 300);
  const unsupported = strList(o.unsupported, 12, 300);
  if (!spec || unparsed === null || !contradictions || !unsupported) {
    return null;
  }
  if (typeof o.stageMentioned !== "boolean") return null;
  const guestCount =
    o.guestCount === null ? null : intIn(o.guestCount, 0, 100_000);
  if (o.guestCount !== null && guestCount === null) return null;
  const capacityNote =
    o.capacityNote === null ? null : str(o.capacityNote, 500);
  if (o.capacityNote !== null && capacityNote === null) return null;
  if (!o.understood || typeof o.understood !== "object") return null;
  const rawUnderstood = o.understood as Obj;
  if (Object.keys(rawUnderstood).length !== SPEC_FIELDS.length) return null;
  const understood = {} as Record<HallSpecField, boolean>;
  for (const f of SPEC_FIELDS) {
    if (typeof rawUnderstood[f] !== "boolean") return null;
    understood[f] = rawUnderstood[f];
  }
  return {
    spec, understood, unparsed, guestCount,
    stageMentioned: o.stageMentioned, contradictions,
    capacityNote, unsupported,
  };
}

function parseTable(v: unknown): TableSpec | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Obj;
  const label = str(o.label, 60);
  const kind = oneOf(o.kind,
    ["round", "long", "row", "square", "oval"] as const);
  const x = numIn(o.x, -20, 120);
  const y = numIn(o.y, -20, 120);
  const seats = intIn(o.seats, 0, 100);
  if (label === null || !kind || x === null || y === null ||
      seats === null || typeof o.vip !== "boolean") {
    return null;
  }
  const table: Obj = { label, kind, x, y, vip: o.vip, seats };
  if (!opt(o, "scale", (n) => numIn(n, 0.3, 2), table)) return null;
  if (!opt(o, "hPct", (n) => numIn(n, 0, 100), table)) return null;
  if (!opt(o, "orient", (n) => oneOf(n, ["v", "h"] as const), table)) {
    return null;
  }
  if (!opt(o, "accessible", boolOrNull, table)) return null;
  if (!opt(o, "displayName", (n) => str(n, 80), table)) return null;
  if (!opt(o, "straight", boolOrNull, table)) return null;
  return table as unknown as TableSpec;
}

function parseLayout(v: unknown): TableSpec[] | null {
  if (v === null) return null;
  if (!Array.isArray(v) || v.length > 200) return null;
  const tables: TableSpec[] = [];
  for (const t of v) {
    const table = parseTable(t);
    if (!table) return null;
    tables.push(table);
  }
  return tables;
}

const THEME_KEYS = [
  "bg", "surface", "ink", "muted", "gold", "goldDeep", "burgundy",
] as const;

function parseTheme(v: unknown): VenueTheme | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Obj;
  const theme: Obj = {};
  for (const k of THEME_KEYS) {
    const c = str(o[k], 7);
    if (c === null || !/^#[0-9a-fA-F]{6}$/.test(c)) return null;
    theme[k] = c;
  }
  return theme as unknown as VenueTheme;
}

function parseDanceFloorFix(
  v: unknown,
): GeneratedLayout["danceFloorFix"] | undefined {
  if (v === null) return null;
  if (!v || typeof v !== "object") return undefined;
  const action = oneOf((v as Obj).action,
    ["reduce-round-to-8", "reserve-centre-clearing"] as const);
  const roundTables = intIn((v as Obj).roundTables, 0, 200);
  if (!action || roundTables === null) return undefined;
  return { action, roundTables };
}

function parseCustomHall(v: unknown): CustomHallDraft | null {
  if (v === null) return null;
  if (!v || typeof v !== "object") return null;
  const o = v as Obj;
  const description = str(o.description, 2000);
  const venueName = str(o.venueName, 120);
  const spec = parseHallSpec(o.spec);
  const notes = strList(o.notes, 20, 300);
  const theme = parseTheme(o.theme);
  const danceFloorFix = parseDanceFloorFix(o.danceFloorFix);
  if (typeof o.active !== "boolean" || description === null ||
      venueName === null || !spec || !notes || !theme ||
      danceFloorFix === undefined ||
      !("parsed" in o) || !("layout" in o)) {
    return null;
  }
  const parsed = parseParsed(o.parsed);
  if (o.parsed !== null && parsed === null) return null;
  const layout = parseLayout(o.layout);
  if (o.layout !== null && layout === null) return null;
  return {
    active: o.active, description, venueName, spec, parsed,
    layout, notes, theme, danceFloorFix,
  };
}

export function parseNewEventDraft(
  raw: string | null,
  now: number,
): NewEventDraft | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Obj;
  if (o.v !== 1) return null;
  if (typeof o.savedAt !== "number" || !Number.isFinite(o.savedAt)) return null;
  if (now - o.savedAt > NEW_EVENT_DRAFT_MAX_AGE_MS || o.savedAt > now) return null;
  const name = str(o.name, 200);
  const date = str(o.date, 40);
  const venueId = str(o.venueId, 120);
  const inviteText = str(o.inviteText, 4000);
  const eventType = oneOf(o.eventType, EVENT_TYPES);
  const linkMode = oneOf(o.linkMode, ["private", "general"] as const);
  const pickMode = oneOf(o.pickMode, ["instant", "approval"] as const);
  const doorMode = oneOf(o.doorMode, ["qr", "name-list"] as const);
  if (
    name === null || date === null || venueId === null ||
    inviteText === null || !eventType || !linkMode || !pickMode ||
    !doorMode || typeof o.noHall !== "boolean" ||
    typeof o.seatingOff !== "boolean" || !Array.isArray(o.meals) ||
    o.meals.length > 12 || !Array.isArray(o.touched) ||
    o.touched.length > 24
  ) {
    return null;
  }
  const meals: MealDraft[] = [];
  for (const m of o.meals) {
    if (!m || typeof m !== "object") return null;
    const en = str((m as Obj).en, 120);
    const ar = str((m as Obj).ar, 120);
    if (en === null || ar === null) return null;
    meals.push({ en, ar });
  }
  const touched = strList(o.touched, 24, 40);
  if (!touched) return null;
  const handDesignId =
    o.handDesignId === null ? null : oneOf(o.handDesignId, DESIGN_IDS);
  if (o.handDesignId !== null && handDesignId === null) return null;
  const draft: NewEventDraft = {
    savedAt: o.savedAt, name, date, eventType, venueId,
    noHall: o.noHall, meals, linkMode, pickMode, doorMode,
    seatingOff: o.seatingOff, handDesignId, inviteText, touched,
  };
  // Custom-hall/photo fields: absent in older drafts (kept absent,
  // so they round-trip as written); present-but-invalid drops the
  // WHOLE draft — a hall or photo is never half-applied.
  if ("customHall" in o) {
    const customHall = parseCustomHall(o.customHall);
    if (o.customHall !== null && customHall === null) return null;
    draft.customHall = customHall;
  }
  if ("customPhoto" in o) {
    if (o.customPhoto !== null &&
        (typeof o.customPhoto !== "string" ||
          o.customPhoto.length > NEW_EVENT_DRAFT_PHOTO_MAX_CHARS ||
          !PHOTO_DATA_URL.test(o.customPhoto))) {
      return null;
    }
    draft.customPhoto = o.customPhoto as string | null;
  }
  if ("photoOmitted" in o) {
    if (typeof o.photoOmitted !== "boolean") return null;
    draft.photoOmitted = o.photoOmitted;
  }
  return isMeaningfulDraft(draft) ? draft : null;
}

export function serializeNewEventDraft(d: NewEventDraft): string {
  return JSON.stringify({ v: 1, ...d });
}
