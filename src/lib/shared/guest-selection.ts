/**
 * Guest selection for bulk edit — Details Wave 2 slice 2 (Screen F).
 *
 * Pure leaf, client-safe (shared, D-4-2 precedent): the filter bar
 * UI imports it by value, so it never sits behind the guests server
 * barrel.
 *
 * The one safety rule, pinned by tests/guest-filter-ui-bulk.test.ts:
 * bulk acts ONLY on selected ∩ currently-shown (filtered) ids. A
 * guest picked under one filter and then filtered out of view is
 * never bulk-edited sight-unseen — what the host sees is exactly
 * what bulk can touch.
 */

export type GuestSelection = ReadonlySet<string>;

/** Toggle one guest; the input set is never mutated. */
export function toggleSelected(
  selected: GuestSelection,
  guestId: string,
): Set<string> {
  const next = new Set(selected);
  if (next.has(guestId)) next.delete(guestId);
  else next.add(guestId);
  return next;
}

/** Add every shown (filtered) id, keeping earlier picks. */
export function selectShown(
  selected: GuestSelection,
  shownIds: readonly string[],
): Set<string> {
  const next = new Set(selected);
  for (const id of shownIds) next.add(id);
  return next;
}

/**
 * The ids a bulk action may touch: selected AND currently shown,
 * in shown order. Filtered-out picks are excluded, always.
 */
export function bulkSelectedIds(
  selected: GuestSelection,
  shownIds: readonly string[],
): string[] {
  return shownIds.filter((id) => selected.has(id));
}

/** Drop picks whose guest no longer exists (after a reload). */
export function pruneSelection(
  selected: GuestSelection,
  existingIds: readonly string[],
): Set<string> {
  const existing = new Set(existingIds);
  return new Set([...selected].filter((id) => existing.has(id)));
}
