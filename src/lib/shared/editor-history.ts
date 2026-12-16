/**
 * Editor undo history — pure rules (slice B, 2026-12-16).
 *
 * Research (study, never copy): every serious editor groups raw
 * events into the step the person meant — a typing burst or one
 * drag is ONE undo step, a discrete action (remove/reorder a
 * section, pick a design) is its own step; a new edit empties
 * the redo stack; history is session-local and bounded; undo is
 * itself saved like any edit (here: it flows through the same
 * debounced autosave, serialized so writes land in order).
 *
 * Snapshots, not commands: the film is one small JSON document
 * (photos are capped data URLs), so a capped stack of whole
 * states is simpler and safer than inverse operations — undo
 * can never half-apply. Cap keeps memory bounded on a phone.
 */
import type { WeddingFilm } from "./wedding-film";

export const EDITOR_HISTORY_CAP = 50;
/** Same-field edits closer than this are one step (typing/drag). */
export const EDITOR_COALESCE_MS = 1000;

/** Keys whose edits arrive as a stream (typing, focal drag,
 *  caption/programme rows). Discrete keys (sectionOrder,
 *  hiddenSections, designId, musicTrackId, toggles…) never
 *  coalesce: each click is a step the host can take back. */
const STREAM_KEYS: ReadonlySet<keyof WeddingFilm> = new Set([
  "photos", "coverPhoto", "hallPhoto", "program", "giftLinks",
  "familiesEn", "familiesAr", "storyEn", "storyAr", "doorsTime",
  "locationNoteEn", "locationNoteAr", "mapsUrl", "mapQuery",
  "dressEn", "dressAr", "parkingEn", "parkingAr",
  "childrenEn", "childrenAr", "giftsEn", "giftsAr",
  "thankYouEn", "thankYouAr", "hallNoteEn", "hallNoteAr",
]);

export interface EditorHistory {
  past: WeddingFilm[];
  future: WeddingFilm[];
  /** Coalescing bookkeeping: last recorded stream key + time. */
  lastKey: string | null;
  lastAt: number;
}

export function emptyEditorHistory(): EditorHistory {
  return { past: [], future: [], lastKey: null, lastAt: 0 };
}

/** The single top-level key that changed, or null when several
 *  changed at once (a discrete, deliberate action). */
export function changedFilmKey(
  prev: WeddingFilm,
  next: WeddingFilm,
): keyof WeddingFilm | null {
  let found: keyof WeddingFilm | null = null;
  for (const key of Object.keys(next) as (keyof WeddingFilm)[]) {
    if (prev[key] !== next[key]) {
      if (found) return null;
      found = key;
    }
  }
  return found;
}

/**
 * Record an edit: `prev` becomes undoable unless this edit
 * continues the same stream (same stream key inside the window)
 * — then the step already on the stack still points at the
 * state before the burst began. Any recorded edit clears redo.
 * No-op edits (prev === next, or nothing changed) record nothing.
 */
export function recordEdit(
  history: EditorHistory,
  prev: WeddingFilm,
  next: WeddingFilm,
  now: number,
): EditorHistory {
  if (prev === next) return history;
  const key = changedFilmKey(prev, next);
  if (key === null && JSON.stringify(prev) === JSON.stringify(next)) return history;
  const coalesce =
    key !== null &&
    STREAM_KEYS.has(key) &&
    history.lastKey === key &&
    now - history.lastAt < EDITOR_COALESCE_MS &&
    history.past.length > 0;
  if (coalesce) {
    return { ...history, future: [], lastAt: now };
  }
  const past = [...history.past, prev].slice(-EDITOR_HISTORY_CAP);
  return {
    past,
    future: [],
    lastKey: key !== null && STREAM_KEYS.has(key) ? key : null,
    lastAt: now,
  };
}

export function undoEdit(
  history: EditorHistory,
  current: WeddingFilm,
): { history: EditorHistory; film: WeddingFilm } | null {
  const film = history.past[history.past.length - 1];
  if (!film) return null;
  return {
    film,
    history: {
      past: history.past.slice(0, -1),
      future: [current, ...history.future].slice(0, EDITOR_HISTORY_CAP),
      lastKey: null,
      lastAt: 0,
    },
  };
}

export function redoEdit(
  history: EditorHistory,
  current: WeddingFilm,
): { history: EditorHistory; film: WeddingFilm } | null {
  const film = history.future[0];
  if (!film) return null;
  return {
    film,
    history: {
      past: [...history.past, current].slice(-EDITOR_HISTORY_CAP),
      future: history.future.slice(1),
      lastKey: null,
      lastAt: 0,
    },
  };
}

/** Name-field parity: the event name lives on the event row, not
 *  in the film, but the host experiences ONE editor — so history
 *  snapshots carry both. A name commit (blur) is one discrete
 *  step; film typing bursts still coalesce exactly as above. */
export interface EditorSnapshot { film: WeddingFilm; name: string }
export interface SnapshotHistory {
  past: EditorSnapshot[];
  future: EditorSnapshot[];
  lastKey: string | null;
  lastAt: number;
}
export function emptySnapshotHistory(): SnapshotHistory {
  return { past: [], future: [], lastKey: null, lastAt: 0 };
}
export function recordSnapshotEdit(
  history: SnapshotHistory,
  prev: EditorSnapshot,
  next: EditorSnapshot,
  now: number,
): SnapshotHistory {
  if (prev === next) return history;
  const nameChanged = prev.name !== next.name;
  const key = nameChanged && prev.film === next.film
    ? "eventName"
    : changedFilmKey(prev.film, next.film);
  if (!nameChanged && key === null &&
      JSON.stringify(prev.film) === JSON.stringify(next.film)) return history;
  const stream = key !== null && key !== "eventName" &&
    STREAM_KEYS.has(key as keyof WeddingFilm);
  const coalesce = stream && history.lastKey === key &&
    now - history.lastAt < EDITOR_COALESCE_MS && history.past.length > 0;
  if (coalesce) return { ...history, future: [], lastAt: now };
  return {
    past: [...history.past, prev].slice(-EDITOR_HISTORY_CAP),
    future: [],
    lastKey: stream ? key : null,
    lastAt: now,
  };
}
export function undoSnapshot(
  history: SnapshotHistory,
  current: EditorSnapshot,
): { history: SnapshotHistory; snapshot: EditorSnapshot } | null {
  const snapshot = history.past[history.past.length - 1];
  if (!snapshot) return null;
  return {
    snapshot,
    history: {
      past: history.past.slice(0, -1),
      future: [current, ...history.future].slice(0, EDITOR_HISTORY_CAP),
      lastKey: null, lastAt: 0,
    },
  };
}
export function redoSnapshot(
  history: SnapshotHistory,
  current: EditorSnapshot,
): { history: SnapshotHistory; snapshot: EditorSnapshot } | null {
  const snapshot = history.future[0];
  if (!snapshot) return null;
  return {
    snapshot,
    history: {
      past: [...history.past, current].slice(-EDITOR_HISTORY_CAP),
      future: history.future.slice(1),
      lastKey: null, lastAt: 0,
    },
  };
}
