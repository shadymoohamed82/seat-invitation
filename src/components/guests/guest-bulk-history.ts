/**
 * Bulk-edit history, read from the audit trail (W2-06).
 *
 * Privacy slice A: audit detail carries guest IDS only. Names
 * join from the current guest list at read time — a removed or
 * erased guest resolves to nothing, and the history line falls
 * back to the count alone. Non-bulk rows and non-JSON detail are
 * not records we render. Newest first, capped at ten lines.
 */
import type { BulkHistoryEntry } from "./GuestBulkPreview";

export interface BulkAuditRow {
  id: string;
  action: string;
  detail: string | null;
  createdAt: string;
}

export function parseBulkHistory(
  rows: BulkAuditRow[],
  guests: { id: string; name: string }[],
): BulkHistoryEntry[] {
  const undoneIds = new Set<string>();
  const entries: BulkHistoryEntry[] = [];
  for (const row of rows) {
    if (row.action !== "guests_bulk_updated" && row.action !== "guests_bulk_undone") continue;
    try {
      const d = JSON.parse(row.detail ?? "{}");
      if (row.action === "guests_bulk_undone" && d.undoes) undoneIds.add(d.undoes);
      entries.push({
        auditId: row.id,
        action: row.action,
        change: d.action,
        value: d.value ?? null,
        count: d.count ?? (d.guests?.length ?? 0),
        names: (d.guests ?? [])
          .map((g: { id: string }) => guests.find((x) => x.id === g.id)?.name)
          .filter((n: string | undefined): n is string => Boolean(n)),
        createdAt: row.createdAt,
        undone: false,
      });
    } catch { /* non-JSON detail: not a bulk record we render */ }
  }
  return entries
    .map((e) => ({ ...e, undone: undoneIds.has(e.auditId) }))
    .slice(0, 10);
}
