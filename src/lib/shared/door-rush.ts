/**
 * Door rush + guest recovery (Wave 4 Slice 4) — pure rules, client-safe.
 *
 * Walk-ins: the host chooses the policy, the safe default is
 * 'host-decides' (the door records the person, the host admits —
 * nobody is turned away silently and nobody walks in uncounted).
 * 'door-admits' is the wedding/rush choice; 'closed' is the strict
 * company night. Even under door-admits a full seated hall never
 * overfills silently: the walk-in waits for the host, plainly.
 *
 * Guest recovery: a taken seat offers the nearest real alternatives
 * (same table first, then nearest tables by hall geometry) — never a
 * silent substitution, never a held/booked seat. A full hall offers
 * the waitlist; the host is notified in the exception inbox and
 * messages the guest themselves — nothing is ever auto-sent.
 *
 * Offline honesty: a sync that finds a guest already inside (second
 * device) is a named duplicate in the summary, earliest entry wins,
 * the count never moves twice.
 */
import type { SeatView, TableWithSeats } from "@/lib/types";

export type WalkinPolicy = "host-decides" | "door-admits" | "closed";
export type WalkinOutcome = "admitted" | "pending" | "closed";

export function normalizeWalkinPolicy(v: unknown): WalkinPolicy {
  return v === "door-admits" || v === "closed" ? v : "host-decides";
}

export function decideWalkIn(
  policy: WalkinPolicy,
  opts: { seatless: boolean; freeSeats: number; partySize: number },
): { outcome: WalkinOutcome; reason?: "capacity" } {
  if (policy === "closed") return { outcome: "closed" };
  if (policy === "host-decides") return { outcome: "pending" };
  if (!opts.seatless && opts.freeSeats < opts.partySize) {
    return { outcome: "pending", reason: "capacity" };
  }
  return { outcome: "admitted" };
}

export interface SeatAlternative {
  seatId: string;
  tableLabel: string;
  seatLabel: string;
  sameTable: boolean;
}

/** Nearest free seats to the one just taken: same table, then by distance. */
export function nearestAlternatives(
  tables: TableWithSeats[],
  takenSeatId: string,
  need: number,
): SeatAlternative[] {
  const origin = tables.find((t) => t.seats.some((s) => s.id === takenSeatId));
  const ranked = [...tables].sort((a, b) => {
    if (!origin) return 0;
    const d = (t: TableWithSeats) =>
      t === origin ? -1 : Math.hypot(t.x - origin.x, t.y - origin.y);
    return d(a) - d(b);
  });
  const out: SeatAlternative[] = [];
  for (const t of ranked) {
    for (const s of t.seats as SeatView[]) {
      if (s.status !== "FREE") continue;
      out.push({
        seatId: s.id, tableLabel: t.label, seatLabel: s.label,
        sameTable: origin ? t === origin : false,
      });
      // Enough to cover the party, at least 3 choices for one guest.
      if (out.length >= Math.max(need, 3)) return out;
    }
  }
  return out;
}

/** Free seats that could still cover a party (recovery vs full). */
export function freeSeatCount(tables: TableWithSeats[]): number {
  return tables.reduce(
    (n, t) => n + t.seats.filter((s) => s.status === "FREE").length, 0,
  );
}

/** Arrivals in the last N minutes — a fact, never a prediction. */
export function arrivalsInWindow(
  checkedInAts: (string | null | undefined)[],
  now: Date,
  minutes: number,
): number {
  const from = now.getTime() - minutes * 60_000;
  return checkedInAts.filter((t) => {
    if (!t) return false;
    const ms = new Date(t).getTime();
    return !Number.isNaN(ms) && ms >= from && ms <= now.getTime();
  }).length;
}

export interface SyncSummary {
  accepted: number;
  duplicates: number;
  rejected: number;
  conflicts: { guestName: string; enteredAt: string }[];
}

/** Reconciliation summary after an outbox drain — conflicts named. */
export function summarizeSync(result: {
  accepted: { operationId: string; result?: unknown }[];
  rejected: { operationId: string; reason: string; permanent?: boolean }[];
}): SyncSummary {
  const summary: SyncSummary = { accepted: 0, duplicates: 0, rejected: result.rejected.length, conflicts: [] };
  for (const a of result.accepted) {
    const r = a.result as {
      ok?: boolean; alreadyEntered?: boolean; duplicateScan?: boolean;
      guestName?: string; enteredAt?: string;
    } | undefined;
    if (r?.duplicateScan) {
      summary.duplicates++;
      summary.conflicts.push({
        guestName: r.guestName ?? "", enteredAt: r.enteredAt ?? "",
      });
    } else {
      summary.accepted++;
    }
  }
  return summary;
}
