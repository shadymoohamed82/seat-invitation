/**
 * Bulk preview leaf (ATLAS W2-06): pure, client-safe. Turns the
 * exact selected∩shown guests + a bulk change into the preview the
 * host confirms — count, who, and current→next per guest — so a
 * bulk edit is never silent and never wider than what was shown.
 * The server re-scopes ids to the event regardless (bulk.ts).
 */
export type BulkPreviewChange =
  | { action: "set-group"; group: string | null }
  | { action: "set-meal"; meal: string | null }
  | { action: "remove" };

export interface BulkPreviewGuest {
  id: string;
  name: string;
  group: string | null;
  meal: string | null;
}

export interface BulkPreviewRow {
  id: string;
  name: string;
  /** Current value (group or meal); null = none set. */
  from: string | null;
  /** Value after confirm; null = cleared (or removed). */
  to: string | null;
  removing: boolean;
}

/** Prominent undo window after a bulk edit (seconds). After it, the
 * undo path remains in the recent-bulk-changes history (audit). */
export const BULK_UNDO_WINDOW_SECONDS = 30;

export function buildBulkPreview(
  guests: readonly BulkPreviewGuest[],
  change: BulkPreviewChange,
): { count: number; rows: BulkPreviewRow[] } {
  const rows = guests.map((g) => ({
    id: g.id,
    name: g.name,
    from: change.action === "set-group" ? g.group : change.action === "set-meal" ? g.meal : g.group,
    to:
      change.action === "set-group"
        ? change.group
        : change.action === "set-meal"
          ? change.meal
          : null,
    removing: change.action === "remove",
  }));
  return { count: rows.length, rows };
}
