/**
 * Device outbox for check-in (client-side).
 *
 * When the venue Wi-Fi drops, scans are NOT lost: each scan is appended to
 * a FIFO outbox in localStorage with its own operation id, and the outbox
 * drains automatically when connectivity returns (on `online`, on an
 * interval, and on page focus). Each entry is deleted only after the
 * server confirms it. The queue is capped so a broken connection cannot
 * grow an unbounded backlog.
 *
 * This is the client half of the pattern in src/lib/checkin.ts; the server
 * half (operation-id dedup + semantic idempotency) makes replay safe.
 */
import type { CheckInEvent } from "./checkin";
import { isEntryCodeFormat } from "./entry-code";
import { newOperationId } from "./operation-id";

const STORAGE_KEY = "seat-invitation:checkin-outbox";
const MAX_QUEUE = 200;

export function loadOutbox(): CheckInEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CheckInEvent[]) : [];
  } catch {
    return [];
  }
}

function saveOutbox(events: CheckInEvent[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(events.slice(-MAX_QUEUE)));
}

/** Append a scan to the outbox. Returns the queued event. */
export function queueCheckIn(
  code: string,
  deviceLabel?: string,
  eventId?: string,
  pin?: string,
): CheckInEvent {
  const event: CheckInEvent = {
    operationId: newOperationId(),
    code,
    scannedAt: new Date().toISOString(),
    deviceLabel,
    // The scope rides with the queued scan (v1.4) — a scan queued at
    // one event's door syncs scoped to that event, never unscoped.
    ...(eventId ? { eventId } : {}),
    // v2.5 (B): the door PIN rides with the queued scan too.
    ...(pin ? { pin } : {}),
  };
  const outbox = loadOutbox();
  outbox.push(event);
  saveOutbox(outbox);
  return event;
}

export function removeFromOutbox(operationId: string): void {
  saveOutbox(loadOutbox().filter((e) => e.operationId !== operationId));
}

/**
 * Drain the outbox against /api/checkin/sync. Returns how many were
 * accepted/rejected. Accepted entries are removed; rejected ones stay
 * queued for the host to resolve (e.g. an unknown code typed by hand).
 *
 * v2.5 (A7): two fixes for the "Sync now doesn't clear it" lie.
 * - A code that cannot be a real entry code (strange characters) is
 *   dropped HERE, before the request — one invalid code used to make
 *   the whole sync request fail validation (400), so NOTHING drained
 *   and the queue never cleared.
 * - A permanently rejected scan (unknown code, or a guest with no
 *   confirmed booking) is removed too — retrying it can never
 *   succeed. Only transient failures stay queued.
 */
export async function drainOutbox(): Promise<{
  accepted: number;
  rejected: number;
  invalidDropped: number;
}> {
  const outbox = loadOutbox();
  if (outbox.length === 0) return { accepted: 0, rejected: 0, invalidDropped: 0 };
  const valid = outbox.filter((e) => isEntryCodeFormat(e.code));
  const invalidDropped = outbox.length - valid.length;
  if (invalidDropped > 0) {
    saveOutbox(valid);
  }
  if (valid.length === 0) return { accepted: 0, rejected: 0, invalidDropped };
  const res = await fetch("/api/checkin/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events: valid }),
  });
  if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
  const data = (await res.json()) as {
    accepted: { operationId: string }[];
    rejected: { operationId: string; reason: string; permanent?: boolean }[];
  };
  for (const a of data.accepted) removeFromOutbox(a.operationId);
  let rejected = 0;
  for (const r of data.rejected) {
    if (r.permanent) removeFromOutbox(r.operationId);
    else rejected++;
  }
  return { accepted: data.accepted.length, rejected, invalidDropped };
}
