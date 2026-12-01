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
): CheckInEvent {
  const event: CheckInEvent = {
    operationId: newOperationId(),
    code,
    scannedAt: new Date().toISOString(),
    deviceLabel,
    // The scope rides with the queued scan (v1.4) — a scan queued at
    // one event's door syncs scoped to that event, never unscoped.
    ...(eventId ? { eventId } : {}),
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
 */
export async function drainOutbox(): Promise<{ accepted: number; rejected: number }> {
  const outbox = loadOutbox();
  if (outbox.length === 0) return { accepted: 0, rejected: 0 };
  const res = await fetch("/api/checkin/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events: outbox }),
  });
  if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
  const data = (await res.json()) as {
    accepted: { operationId: string }[];
    rejected: { operationId: string; reason: string }[];
  };
  for (const a of data.accepted) removeFromOutbox(a.operationId);
  return { accepted: data.accepted.length, rejected: data.rejected.length };
}
