/**
 * Create-flow draft persistence (clarity remainder, Slice B).
 *
 * Leaving /events/new used to discard every choice — the exit note
 * had to say so. The core choices now survive on THIS device only
 * (localStorage, never sent anywhere, no account, no automatic
 * anything): name, date, type, hall choice, meals, the three mode
 * dials, seating dial, design pick, invitation words, and which
 * settings were hand-touched (so a type re-pick still respects
 * them after a restore).
 *
 * Deliberately NOT persisted: photos (large data URLs), the
 * custom-hall draft (parsed layout/spec — its own slice), template
 * carried settings, vision results, and anything credential-shaped.
 * A draft older than 14 days, a malformed draft, or a draft from a
 * future version is dropped, never half-applied. Validation is
 * pure and total: parse returns a clean draft or null.
 */
import type { EventTypeKey, MealDraft } from "./new-event-presets";
import type { WeddingDesignId } from "./wedding-design";

export const NEW_EVENT_DRAFT_KEY = "seat:new-event-draft:v1";
export const NEW_EVENT_DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

const EVENT_TYPES: readonly EventTypeKey[] = [
  "annual-dinner", "wedding", "engagement", "katb-kitab", "henna",
  "birthday", "graduation", "baby-shower", "standing-reception",
  "conference", "open-house", "custom",
];
const DESIGN_IDS: readonly WeddingDesignId[] = [
  "arch-ivory", "garden-dusk", "quiet-line", "winter-arch",
];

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
}

/** A draft worth keeping: the host actually wrote or chose
 *  something. Untouched defaults never create a draft, so a fresh
 *  visit that leaves immediately restores nothing. */
export function isMeaningfulDraft(
  d: Omit<NewEventDraft, "savedAt">,
): boolean {
  return (
    d.name.trim() !== "" ||
    d.date !== "" ||
    d.inviteText.trim() !== "" ||
    d.touched.length > 0
  );
}

function str(v: unknown, max: number): string | null {
  return typeof v === "string" && v.length <= max ? v : null;
}
function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : null;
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
  const o = v as Record<string, unknown>;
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
    const en = str((m as Record<string, unknown>).en, 120);
    const ar = str((m as Record<string, unknown>).ar, 120);
    if (en === null || ar === null) return null;
    meals.push({ en, ar });
  }
  const touched: string[] = [];
  for (const t of o.touched) {
    const s = str(t, 40);
    if (s === null) return null;
    touched.push(s);
  }
  const handDesignId =
    o.handDesignId === null ? null : oneOf(o.handDesignId, DESIGN_IDS);
  if (o.handDesignId !== null && handDesignId === null) return null;
  const draft: NewEventDraft = {
    savedAt: o.savedAt, name, date, eventType, venueId,
    noHall: o.noHall, meals, linkMode, pickMode, doorMode,
    seatingOff: o.seatingOff, handDesignId, inviteText, touched,
  };
  return isMeaningfulDraft(draft) ? draft : null;
}

export function serializeNewEventDraft(d: NewEventDraft): string {
  return JSON.stringify({ v: 1, ...d });
}
