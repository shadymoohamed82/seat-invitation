/**
 * E11 — men/women separated halls (Gulf/Egypt persona-true).
 *
 * One event, two halls. In Gulf weddings the men's and women's
 * celebrations are parallel nights: different reception times (men
 * after Isha, women later with the zaffa), different gates and door
 * teams, different hosts named on the invitation, and privacy notes
 * (no photography, children policy) that belong only on the women's
 * invitation. Each guest holds ONE hall's invitation and must never
 * read the other hall's time, gate or notes — a combined card makes
 * guests arrive at the wrong time and leaks the women's details.
 * In Egypt the same shape appears as two sections/halls for
 * conservative families. So the model is data, not a type flag:
 * `events.hall_sections` NULL = one hall (today, unchanged); a
 * two-entry JSON = separated halls, each guest/table assigned to
 * exactly one section, the door lane scoped to its hall.
 *
 * Pure, client-safe leaf: validation, guest scoping, door decision
 * and per-hall counts. Capability branches on this data only —
 * never on the event-type label (persona-true defaults).
 */
import { isRealDateTime, normalizeDateTimeInput } from "./input-normalize";

export type HallSectionId = "men" | "women";

export interface HallSection {
  id: HallSectionId;
  /** Host-editable hall name, English UI. */
  labelEn: string;
  /** Host-editable hall name, Arabic UI (Arabic script only). */
  labelAr: string;
  /** This hall's reception time (ISO), null = the event time. */
  startsAt: string | null;
  /** This hall's entrance/gate, per language ("" = not stated). */
  gateEn: string;
  gateAr: string;
  /** This hall's own note (e.g. women's no-photography), per language. */
  noteEn: string;
  noteAr: string;
}

const ARABIC = /[؀-ۿ]/;

/** The persona-true starting point the host edits, never a lock-in:
 * both halls named, the women's privacy note prefilled (the note
 * every Gulf women's invitation carries), times/gates left for the
 * host — inventing a time would send guests wrong. */
export function defaultHallSections(): HallSection[] {
  return [
    { id: "men", labelEn: "Men's hall", labelAr: "قاعة الرجال", startsAt: null, gateEn: "", gateAr: "", noteEn: "", noteAr: "" },
    {
      id: "women", labelEn: "Women's hall", labelAr: "قاعة النساء", startsAt: null, gateEn: "", gateAr: "",
      noteEn: "Please, no photography inside the hall.",
      noteAr: "حرصاً على خصوصية الجميع، نرجو عدم التصوير داخل القاعة.",
    },
  ];
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Validate a host-supplied sections value for a WRITE (creation /
 * settings). Null = separated halls off. Anything else must be
 * exactly the two halls, each with an English and an Arabic name
 * (language purity: the Arabic name is Arabic script, never Latin
 * shown in the Arabic UI), a real time when one is stated, and
 * bounded gate/note text. Returns the normalised pair, men first.
 */
export function validateHallSections(input: unknown): HallSection[] | null {
  if (input === null || input === undefined) return null;
  if (!Array.isArray(input) || input.length !== 2) {
    throw new Error("Separated halls need exactly two halls: men and women.");
  }
  const byId = new Map<string, HallSection>();
  for (const raw of input) {
    const r = (raw ?? {}) as Record<string, unknown>;
    const id = r.id;
    if (id !== "men" && id !== "women") {
      throw new Error("Separated halls need exactly two halls: men and women.");
    }
    if (byId.has(id)) throw new Error("Separated halls need exactly two halls: men and women.");
    const labelEn = clean(r.labelEn, 60);
    const labelAr = clean(r.labelAr, 60);
    if (!labelEn) throw new Error("Each hall needs an English name.");
    if (!labelAr || !ARABIC.test(labelAr)) {
      throw new Error("Each hall needs an Arabic name in Arabic script.");
    }
    const startsAt = r.startsAt === null || r.startsAt === undefined || r.startsAt === ""
      ? null
      : normalizeDateTimeInput(clean(r.startsAt, 40));
    if (startsAt !== null && !isRealDateTime(startsAt)) {
      throw new Error("Each hall's time must be a valid date and time.");
    }
    const gateAr = clean(r.gateAr, 80);
    const noteAr = clean(r.noteAr, 240);
    if ((gateAr && !ARABIC.test(gateAr)) || (noteAr && !ARABIC.test(noteAr))) {
      throw new Error("Arabic hall text must be in Arabic script.");
    }
    byId.set(id, {
      id, labelEn, labelAr, startsAt,
      gateEn: clean(r.gateEn, 80), gateAr,
      noteEn: clean(r.noteEn, 240), noteAr,
    });
  }
  return [byId.get("men")!, byId.get("women")!];
}

/** Read a stored value: corrupt/hand-edited JSON reads as one hall
 * (off) instead of crashing a guest page — writes are validated, so
 * this only ever fires on data the app did not write. */
export function parseHallSections(raw: unknown): HallSection[] | null {
  if (raw === null || raw === undefined) return null;
  try {
    return validateHallSections(typeof raw === "string" ? JSON.parse(raw) : raw);
  } catch {
    return null;
  }
}

export function isHallSectionId(value: unknown): value is HallSectionId {
  return value === "men" || value === "women";
}

/** The one hall a guest may see, or null (off, or unassigned —
 * an unassigned guest sees NEITHER hall's details until the host
 * assigns them; guessing a hall would leak the other one). */
export function sectionForGuest(
  sections: HallSection[] | null,
  guestSectionId: string | null | undefined,
): HallSection | null {
  if (!sections) return null;
  return sections.find((s) => s.id === guestSectionId) ?? null;
}

/** Sections as a guest payload may carry them: off stays null; on
 * becomes only their own hall ([] when unassigned). The other
 * hall's time/gate/note never leave the server for this guest. */
export function sectionsForGuestPayload(
  sections: HallSection[] | null,
  guestSectionId: string | null | undefined,
): HallSection[] | null {
  if (!sections) return null;
  const own = sectionForGuest(sections, guestSectionId);
  return own ? [own] : [];
}

/** Tables a guest may see/pick from: off = every table (today); on
 * = only their hall's tables. An unassigned table is hidden from
 * every guest until the host places it — safe, never leaked. */
export function tablesForGuest<T extends { sectionId?: string | null }>(
  tables: T[],
  sections: HallSection[] | null,
  guestSectionId: string | null | undefined,
): T[] {
  if (!sections) return tables;
  if (!isHallSectionId(guestSectionId)) return [];
  return tables.filter((t) => t.sectionId === guestSectionId);
}

/** Host twin/map view: one hall at a time (never both halls mixed
 * in one map), or the unassigned tables the host still must place.
 * Off = every table, exactly today. Guest payloads are already
 * scoped by tablesForGuest; this is the host-side twin filter. */
export type HallView = HallSectionId | "unassigned";
export function tablesForHallView<T extends { sectionId?: string | null }>(
  tables: T[], sections: HallSection[] | null, view: HallView,
): T[] {
  if (!sections) return tables;
  return tables.filter((t) => (isHallSectionId(t.sectionId) ? t.sectionId : "unassigned") === view);
}

export type DoorSectionDecision = "admit" | "wrong-hall" | "lane-required" | "unassigned";

/**
 * The door lane rule: two gates, two teams. A pass for one hall is
 * refused at the other hall's gate, and a separated event's door
 * must say which gate it is — an unscoped scan would let either
 * hall's pass in anywhere, defeating the separation. An unassigned
 * guest is named as such so the team sends them to the host, never
 * guesses their hall. One-hall events always admit (today).
 */
export function doorSectionDecision(
  sections: HallSection[] | null,
  guestSectionId: string | null | undefined,
  doorSectionId: string | null | undefined,
): DoorSectionDecision {
  if (!sections) return "admit";
  if (!isHallSectionId(guestSectionId)) return "unassigned";
  if (!isHallSectionId(doorSectionId)) return "lane-required";
  return guestSectionId === doorSectionId ? "admit" : "wrong-hall";
}

export interface SectionCount { guests: number; confirmedSeats: number; arrivedSeats: number }

/** Per-hall counters (the host watches each hall fill separately),
 * party-size seats, unassigned named — never silently folded in. */
export function sectionCounts(
  guests: { sectionId?: string | null; status: string; partySize: number }[],
): Record<HallSectionId | "unassigned", SectionCount> {
  const out: Record<HallSectionId | "unassigned", SectionCount> = {
    men: { guests: 0, confirmedSeats: 0, arrivedSeats: 0 },
    women: { guests: 0, confirmedSeats: 0, arrivedSeats: 0 },
    unassigned: { guests: 0, confirmedSeats: 0, arrivedSeats: 0 },
  };
  for (const g of guests) {
    const bucket = out[isHallSectionId(g.sectionId) ? g.sectionId : "unassigned"];
    bucket.guests += 1;
    if (g.status === "CONFIRMED" || g.status === "ARRIVED") bucket.confirmedSeats += g.partySize;
    if (g.status === "ARRIVED") bucket.arrivedSeats += g.partySize;
  }
  return out;
}

/** Public/door-meta shape: hall NAMES only (the door lane picker
 * needs them); each hall's time, gate and note are that hall's
 * guests' business and never ride a non-host payload. */
export function sectionsForPublic(sections: HallSection[] | null): HallSection[] | null {
  if (!sections) return null;
  return sections.map((s) => ({ ...s, startsAt: null, gateEn: "", gateAr: "", noteEn: "", noteAr: "" }));
}
