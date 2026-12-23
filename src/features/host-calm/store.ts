/**
 * Host calm store (Wave 4 Slice 3) — server-only.
 *
 * Freeze + print-run snapshots are computed HERE from the database
 * (guests + bookings), never trusted from the client, so the
 * frozen numbers, the live diff and the dashboard counts are the
 * same numbers. One freeze row per event (re-freeze replaces,
 * host's explicit tap); print runs are append-only versions.
 */
import { randomUUID } from "node:crypto";
import { getDb, nowIso, row, rows, withTransaction, type DbAdapter } from "@/lib/db";
import {
  cateringSnapshot, printPackSnapshot,
  type CalmGuest, type CateringSnapshot, type PrintPackSnapshot,
} from "@/lib/shared/host-calm";
import type { GuestStatus } from "@/lib/types";

interface GuestRow {
  id: string; name: string; status: GuestStatus; meal: string | null;
  party_size: number; note: string | null;
  access_request: "entrance" | "step-free" | null;
}
interface SeatRow { guest_id: string; table_label: string; seat_label: string; display_name: string | null }

async function loadCalmGuests(
  eventId: string,
  tx?: DbAdapter,
): Promise<{ guests: CalmGuest[]; displayNames: Map<string, string> }> {
  const db = tx ?? (await getDb());
  const guestRows = rows<GuestRow>(await db.prepare(
    `SELECT id, name, status, meal, party_size, note, access_request
     FROM guests WHERE event_id = ?`,
  ).all(eventId));
  // Tenant-scoped joins, same rule as listGuests: a corrupt or
  // pre-composite-FK cross-event row never puts a foreign table
  // label/display name into this event's freeze or print pack
  // (the guest stays, unseated). Explicit columns already; no
  // LIMIT — freeze/print are complete-event snapshots, bounded
  // by the one event. bookings.event_id is not named (pre-010
  // schemas do not have it).
  const seatRows = rows<SeatRow>(await db.prepare(
    `SELECT b.guest_id, t.label AS table_label, s.label AS seat_label, t.display_name
     FROM bookings b
     JOIN seats s ON s.id = b.seat_id
     JOIN guests g ON g.id = b.guest_id AND g.event_id = s.event_id
     JOIN tables t ON t.id = s.table_id AND t.event_id = s.event_id
     WHERE s.event_id = ?`,
  ).all(eventId));
  const seatsByGuest = new Map<string, { tableLabel: string; seatLabel: string }[]>();
  const displayNames = new Map<string, string>();
  for (const s of seatRows) {
    const list = seatsByGuest.get(s.guest_id) ?? [];
    list.push({ tableLabel: s.table_label, seatLabel: s.seat_label });
    seatsByGuest.set(s.guest_id, list);
    if (s.display_name) displayNames.set(s.table_label, s.display_name);
  }
  return {
    displayNames,
    guests: guestRows.map((g) => ({
      id: g.id, name: g.name, status: g.status, meal: g.meal,
      partySize: g.party_size, note: g.note, accessRequest: g.access_request,
      seats: seatsByGuest.get(g.id) ?? [],
    })),
  };
}

export interface HostCalmState {
  freeze: { frozenAt: string; snapshot: CateringSnapshot } | null;
  lastPrint: { version: number; createdAt: string; snapshot: PrintPackSnapshot } | null;
}

export async function getHostCalmState(eventId: string): Promise<HostCalmState> {
  const db = await getDb();
  const freeze = row<{ frozen_at: string; snapshot_json: string }>(await db.prepare(
    `SELECT frozen_at, snapshot_json FROM event_catering_freeze WHERE event_id = ?`,
  ).get(eventId));
  const print = row<{ version: number; created_at: string; snapshot_json: string }>(await db.prepare(
    `SELECT version, created_at, snapshot_json FROM event_print_runs
     WHERE event_id = ? ORDER BY version DESC LIMIT 1`,
  ).get(eventId));
  return {
    freeze: freeze ? { frozenAt: freeze.frozen_at, snapshot: JSON.parse(freeze.snapshot_json) } : null,
    lastPrint: print
      ? { version: print.version, createdAt: print.created_at, snapshot: JSON.parse(print.snapshot_json) }
      : null,
  };
}

export async function freezeCatering(eventId: string, hasSeating: boolean): Promise<HostCalmState["freeze"]> {
  const { guests } = await loadCalmGuests(eventId);
  const snapshot = cateringSnapshot(guests, hasSeating);
  const frozenAt = nowIso();
  const db = await getDb();
  await db.prepare(
    `INSERT INTO event_catering_freeze (event_id, frozen_at, snapshot_json) VALUES (?, ?, ?)
     ON CONFLICT(event_id) DO UPDATE SET frozen_at = excluded.frozen_at, snapshot_json = excluded.snapshot_json`,
  ).run(eventId, frozenAt, JSON.stringify(snapshot));
  return { frozenAt, snapshot };
}

export async function unfreezeCatering(eventId: string): Promise<void> {
  const db = await getDb();
  await db.prepare(`DELETE FROM event_catering_freeze WHERE event_id = ?`).run(eventId);
}

/**
 * Record one print-pack run with the next version for THIS event.
 *
 * Version allocation is MAX(version)+1 and idx_print_runs_event
 * (migration 031) is non-unique, so the read-then-insert must be
 * serialised or two managers printing at once both read the same
 * MAX and record duplicate versions (proven RED: 8 parallel runs
 * all landed version 1). The event row is the lock: one
 * transaction locks `events WHERE id = ? FOR UPDATE` on Postgres
 * (SQLite serialises writers with BEGIN IMMEDIATE, so it needs no
 * lock clause — the link-resends precedent), then reads the
 * snapshot, the MAX and inserts, all under that lock. A concurrent
 * print for the same event waits and then sees the committed MAX;
 * a foreign event locks a different row, so its numbering is
 * neither blocked nor moved. Reading the snapshot after the lock
 * also keeps version order equal to snapshot order.
 *
 * No UNIQUE(event_id, version) migration: it would fail to build
 * over any duplicate versions the race already wrote in
 * production, and renumbering printed history to satisfy it would
 * rewrite what the door team was handed. The lock prevents new
 * duplicates without touching history. Callers must not already
 * hold a transaction (the host-calm route does not).
 */
export async function recordPrintRun(eventId: string): Promise<NonNullable<HostCalmState["lastPrint"]>> {
  return withTransaction(async (tx) => {
    const lock = tx.kind === "pg" ? " FOR UPDATE" : "";
    const event = row<{ id: string }>(
      await tx.prepare(`SELECT id FROM events WHERE id = ?${lock}`).get(eventId),
    );
    if (!event) throw new Error("Event not found");
    const { guests, displayNames } = await loadCalmGuests(eventId, tx);
    const snapshot = printPackSnapshot(guests, displayNames);
    const prev = row<{ v: number | null }>(await tx.prepare(
      `SELECT MAX(version) AS v FROM event_print_runs WHERE event_id = ?`,
    ).get(eventId));
    const version = (prev?.v ?? 0) + 1;
    const createdAt = nowIso();
    await tx.prepare(
      `INSERT INTO event_print_runs (id, event_id, version, hash, snapshot_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), eventId, version, snapshot.hash, JSON.stringify(snapshot), createdAt);
    return { version, createdAt, snapshot };
  });
}
