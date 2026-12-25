/**
 * Device outbox for check-in (client-side).
 *
 * When the venue Wi-Fi drops, scans are NOT lost: each scan is appended to
 * a FIFO outbox in localStorage with its own operation id, and the outbox
 * drains automatically when connectivity returns (on `online`, on an
 * interval, and on page focus).
 *
 * Notes round 2 (defect 2) — the outbox NEVER drops an unsynced entry:
 * the old save sliced the queue to the last 200, silently deleting the
 * oldest scans, and the sync schema caps one batch at 200 so a bigger
 * queue could never drain at all. Now:
 * - 200 is a WARNING threshold (operator-visible) and the drain batch
 *   size, not a storage cap. Every queued scan persists until the
 *   server acks it.
 * - Each entry carries a state that survives reopen: `pending` (not
 *   yet acked), `failed` (a sync attempt failed transiently — will
 *   retry), `rejected` (the server refused it permanently, or the
 *   code cannot be real — needs the operator/host, never auto-retried
 *   and never deleted until the operator explicitly dismisses it).
 *   `synced` entries are deleted, and only after the server ack.
 * - Drain sends FIFO batches of at most 200 (the sync schema's cap);
 *   a transient failure mid-drain keeps the rest queued, marked
 *   `failed`, and stops — partial success is reported, never hidden.
 * - If localStorage itself refuses the write (quota/private mode),
 *   entries stay in an in-memory mirror for this session and
 *   `outboxState().persistFailed` flags it so the door can warn
 *   honestly instead of pretending the scan is safely stored.
 *
 * This is the client half of the pattern in src/features/checkin; the server
 * half (operation-id dedup + payload comparison + semantic idempotency)
 * makes replay safe.
 */
import type { CheckInEvent } from "./shared/checkin-types";
import { isEntryCodeFormat } from "./entry-code";
import { newOperationId } from "./operation-id";

const STORAGE_KEY = "seat-invitation:checkin-outbox";
/** Warning threshold + sync batch size. NOT a storage cap. */
export const OUTBOX_WARN_AT = 200;

export type OutboxEntryState = "pending" | "failed" | "rejected";

export interface OutboxEntry extends CheckInEvent {
  state: OutboxEntryState;
  /** Sync attempts that failed transiently. */
  attempts: number;
  /** Last refusal/failure reason, for the operator. Never a secret. */
  lastError?: string;
}

export interface OutboxState {
  pending: number;
  failed: number;
  rejected: number;
  total: number;
  /** At/over the warning threshold — sync soon, nothing is dropped. */
  overCapacity: boolean;
  /** localStorage refused the last write; entries live in memory only. */
  persistFailed: boolean;
  rejectedEntries: OutboxEntry[];
}

// In-memory mirror, used only when persistence fails (quota). It is
// also the reason a quota failure cannot silently eat a scan during
// the night: the entry stays drainable until the page closes, and
// the door banner says so.
let memoryMirror: OutboxEntry[] | null = null;
let persistFailed = false;

/**
 * Transform3 security: PIN + door credential NEVER rest in
 * localStorage. Persisted entries are stripped of both; the
 * secrets live only in this in-memory vault keyed by operation
 * id, and drain reattaches them (or the door's current secrets
 * after a reload + PIN re-entry). The operation id never changes
 * across retries — idempotency is untouched.
 */
const secretVault = new Map<string, { pin?: string; doorCredential?: string }>();

function stripSecrets(e: OutboxEntry): OutboxEntry {
  const { pin: _p, doorCredential: _c, ...rest } = e as OutboxEntry & {
    pin?: string; doorCredential?: string;
  };
  return rest as OutboxEntry;
}
function withVaultSecrets(e: OutboxEntry): OutboxEntry {
  const v = secretVault.get(e.operationId);
  if (!v) return e;
  return { ...e, ...(v.pin ? { pin: v.pin } : {}), ...(v.doorCredential ? { doorCredential: v.doorCredential } : {}) };
}

function normalize(raw: unknown): OutboxEntry[] {
  if (!Array.isArray(raw)) return [];
  // Hardening slice B: one corrupt entry must not nuke the whole
  // outbox. Before this, a null/primitive entry threw inside
  // loadOutbox's try, the queue read as EMPTY, and the next append
  // overwrote storage with just the new scan — every unsynced
  // scan silently gone. Entries without a usable operation id
  // can never be acked or deduped, so they are dropped here;
  // duplicate operation ids keep the FIRST (FIFO truth — the
  // later copy is the same operation, and ack/removal by id
  // would otherwise delete both).
  const seen = new Set<string>();
  const entries: OutboxEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const e = item as Partial<OutboxEntry>;
    if (typeof e.operationId !== "string" || e.operationId === "") continue;
    if (seen.has(e.operationId)) continue;
    seen.add(e.operationId);
    const { state: _state, attempts: _attempts, lastError: _lastError, pin: _pin, doorCredential: _cred, ...event } = e as typeof e & { pin?: string; doorCredential?: string };
    entries.push({
      ...(event as CheckInEvent),
      state: e.state === "failed" || e.state === "rejected" ? e.state : "pending",
      attempts:
        typeof e.attempts === "number" && Number.isFinite(e.attempts) && e.attempts > 0
          ? Math.floor(e.attempts)
          : 0,
      ...(typeof e.lastError === "string" && e.lastError
        ? { lastError: e.lastError }
        : {}),
    });
  }
  return entries;
}

export function loadOutbox(): OutboxEntry[] {
  if (memoryMirror) return memoryMirror.map(withVaultSecrets);
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const entries = normalize(JSON.parse(raw));
    // Legacy entries may carry plaintext secrets on disk: rewrite
    // the stored copy stripped, once, on first read.
    if (raw.includes('"pin"') || raw.includes('"doorCredential"')) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.map(stripSecrets)));
      } catch { /* quota — vault/memory path still protects new writes */ }
    }
    return entries.map(withVaultSecrets);
  } catch {
    return [];
  }
}

/** Persist ALL entries. Returns false (and mirrors in memory) on quota. */
function saveOutbox(entries: OutboxEntry[]): boolean {
  if (typeof window === "undefined") {
    memoryMirror = entries;
    return false;
  }
  for (const e of entries) {
    const sec = e as OutboxEntry & { pin?: string; doorCredential?: string };
    if (sec.pin || sec.doorCredential) {
      secretVault.set(e.operationId, { pin: sec.pin, doorCredential: sec.doorCredential });
    }
  }
  const live = new Set(entries.map((e) => e.operationId));
  for (const id of [...secretVault.keys()]) if (!live.has(id)) secretVault.delete(id);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.map(stripSecrets)));
    memoryMirror = null;
    persistFailed = false;
    return true;
  } catch {
    memoryMirror = entries;
    persistFailed = true;
    return false;
  }
}

export function outboxState(): OutboxState {
  const entries = loadOutbox();
  const count = (state: OutboxEntryState) =>
    entries.filter((e) => e.state === state).length;
  const pending = count("pending");
  const failed = count("failed");
  return {
    pending,
    failed,
    rejected: count("rejected"),
    total: entries.length,
    overCapacity: pending + failed >= OUTBOX_WARN_AT,
    persistFailed,
    rejectedEntries: entries.filter((e) => e.state === "rejected"),
  };
}

function append(event: CheckInEvent): OutboxEntry {
  const entry: OutboxEntry = { ...event, state: "pending", attempts: 0 };
  const outbox = loadOutbox();
  outbox.push(entry);
  saveOutbox(outbox);
  return entry;
}

/** Append a scan to the outbox. Returns the queued entry. */
export function queueCheckIn(
  code: string,
  deviceLabel?: string,
  eventId?: string,
  pin?: string,
  method?: "qr" | "typed-code",
  doorCredential?: string,
  sectionId?: "men" | "women",
  // D3 (Transform4): the door mints ONE operation id per scan and
  // passes it here when the online POST fails/aborts, so the queued
  // replay is the SAME operation the server may already have seen —
  // dedup acks it instead of double-counting. Omitted = mint here.
  operationId?: string,
): OutboxEntry {
  return append({
    operationId: operationId ?? newOperationId(),
    code,
    scannedAt: new Date().toISOString(),
    deviceLabel,
    // The method rides with the queued entry (design §5) — a typed
    // code queued offline is still a typed code when it syncs, not
    // a scan. A camera scan passes 'qr' explicitly; an old caller
    // omits it and the server reads the historic default.
    ...(method ? { method } : {}),
    // The scope rides with the queued scan (v1.4) — a scan queued at
    // one event's door syncs scoped to that event, never unscoped.
    ...(eventId ? { eventId } : {}),
    // v2.5 (B): the door PIN rides with the queued scan too.
    ...(pin ? { pin } : {}),
    // Security A: sync is a door API — the credential rides too.
    ...(doorCredential ? { doorCredential } : {}),
    ...(sectionId ? { sectionId } : {}),
  });
}

/**
 * Append a MANUAL check-in to the outbox (full-team round, Phase 2,
 * door mode — design §4, offline note). The entry carries the GUEST
 * ID, never the entry code: the code is the guest's credential and
 * never travels to (or rests on) the door device — the server
 * resolves it from the id at sync time, exactly like the online
 * manual route. The method is 'manual-name', or
 * 'manual-host-confirmed' when the host already confirmed this guest
 * by phone (design §4 step 5).
 */
export function queueManualCheckIn(
  guestId: string,
  opts?: {
    deviceLabel?: string;
    eventId?: string;
    pin?: string;
    doorCredential?: string;
    hostConfirmed?: boolean;
    sectionId?: "men" | "women";
    // Same rule as queueCheckIn (D3): the door mints ONE operation
    // id per manual check-in and passes it here when the online
    // POST fails/aborts, so a replay of a POST that actually
    // landed dedups instead of re-entering the guest.
    operationId?: string;
  },
): OutboxEntry {
  return append({
    operationId: opts?.operationId ?? newOperationId(),
    guestId,
    method: opts?.hostConfirmed ? "manual-host-confirmed" : "manual-name",
    scannedAt: new Date().toISOString(),
    deviceLabel: opts?.deviceLabel,
    ...(opts?.eventId ? { eventId: opts.eventId } : {}),
    ...(opts?.pin ? { pin: opts.pin } : {}),
    ...(opts?.doorCredential ? { doorCredential: opts.doorCredential } : {}),
    ...(opts?.sectionId ? { sectionId: opts.sectionId } : {}),
  });
}

export function queueWalkIn(
  name: string, partySize: number, eventId: string, pin?: string, doorCredential?: string,
  sectionId?: "men" | "women",
  // Same D3 rule: a walk-in POST that landed but whose response
  // was lost must replay as the SAME operation — a fresh id would
  // create a second walk-in guest and double-count the party.
  operationId?: string,
): OutboxEntry {
  return append({
    operationId: operationId ?? newOperationId(),
    walkin: { name, partySize },
    scannedAt: new Date().toISOString(),
    deviceLabel: "door",
    eventId,
    ...(pin ? { pin } : {}),
    ...(doorCredential ? { doorCredential } : {}),
    // E11: the chosen hall rides with the queued walk-in.
    ...(sectionId ? { sectionId } : {}),
  });
}

/** Delete after a server ack (or an explicit operator action). */
export function removeFromOutbox(operationId: string): void {
  saveOutbox(loadOutbox().filter((e) => e.operationId !== operationId));
}

/**
 * The ONLY way a rejected entry leaves the device: the operator
 * looked at it and dismissed it (or all of them). Pending/failed
 * entries are never touched by this.
 */
export function dismissRejected(operationId?: string): void {
  saveOutbox(
    loadOutbox().filter(
      (e) => e.state !== "rejected" || (operationId !== undefined && e.operationId !== operationId),
    ),
  );
}

function markEntries(
  operationIds: Set<string>,
  patch: (e: OutboxEntry) => OutboxEntry,
): void {
  saveOutbox(loadOutbox().map((e) => (operationIds.has(e.operationId) ? patch(e) : e)));
}

export interface DrainResult {
  accepted: number;
  /** Permanently refused this drain — kept on device as `rejected`. */
  rejected: number;
  /** Entries whose code cannot be real — kept as `rejected`, not dropped. */
  invalidRejected: number;
  /** @deprecated Always 0: nothing is dropped any more. */
  invalidDropped: number;
  /** Transiently refused/failed this drain — kept, will retry. */
  failed: number;
  /** Wave 4 Slice 4: reconciliation — duplicates named, never hidden. */
  duplicates: number;
  conflicts: { guestName: string; enteredAt: string }[];
}

/**
 * Drain the outbox against /api/checkin/sync in FIFO batches the
 * schema accepts. Accepted entries are deleted (the ack); permanent
 * rejections become `rejected` and stay visible; transient failures
 * become `failed` and stay queued. Throws on a transport/HTTP
 * failure after marking the attempted batch `failed`, so callers
 * keep their existing "still offline" handling.
 */
/**
 * Single-flight drain (hardening slice B): `online`, the interval
 * and page focus can all fire together, and two concurrent drains
 * sent the same FIFO batch twice (server idempotency kept counts
 * honest, but attempts/rejected bookkeeping raced). Concurrent
 * callers share the in-flight drain; its loop re-reads the outbox
 * per batch, so scans queued mid-drain are still picked up, and
 * the next trigger drains anything queued after the final read.
 */
let drainInFlight: Promise<DrainResult> | null = null;

export interface DrainSecrets {
  eventId?: string;
  pin?: string;
  doorCredential?: string;
}
export function drainOutbox(secrets?: DrainSecrets): Promise<DrainResult> {
  if (drainInFlight) return drainInFlight;
  drainInFlight = drainOutboxOnce(secrets).finally(() => {
    drainInFlight = null;
  });
  return drainInFlight;
}

async function drainOutboxOnce(secrets?: DrainSecrets): Promise<DrainResult> {
  const result: DrainResult = {
    accepted: 0, rejected: 0, invalidRejected: 0, invalidDropped: 0,
    failed: 0, duplicates: 0, conflicts: [],
  };
  // A code that cannot be a real entry code would fail the whole
  // batch's validation (v2.5 A7) — but deleting it was silent loss.
  // It becomes `rejected` with the reason on it instead. Manual and
  // walk-in entries carry no code and are valid by construction.
  const invalid = loadOutbox().filter(
    (e) => e.state !== "rejected" && !e.guestId && !e.walkin && !isEntryCodeFormat(e.code ?? ""),
  );
  if (invalid.length > 0) {
    markEntries(new Set(invalid.map((e) => e.operationId)), (e) => ({
      ...e, state: "rejected", lastError: "INVALID_CODE",
    }));
    result.invalidRejected = invalid.length;
    result.rejected += invalid.length;
  }

  const { summarizeSync } = await import("./shared/door-rush");
  for (;;) {
    const sendable = loadOutbox().filter((e) => e.state !== "rejected");
    if (sendable.length === 0) return result;
    const batch = sendable.slice(0, OUTBOX_WARN_AT);
    let data: {
      accepted: { operationId: string; result?: unknown }[];
      rejected: { operationId: string; reason: string; error?: string; permanent?: boolean }[];
    };
    try {
      const res = await fetch("/api/checkin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // State/attempts are device bookkeeping — never sent.
        body: JSON.stringify({
          events: batch.map(({ state: _s, attempts: _a, lastError: _l, ...event }) => {
            // Reattach current door secrets to entries queued
            // before a reload (same event only) — same operation
            // id, so the retry is idempotent, never a double count.
            const ev = event as typeof event & { pin?: string; doorCredential?: string; eventId?: string };
            if (secrets && (!secrets.eventId || ev.eventId === secrets.eventId)) {
              if (!ev.pin && secrets.pin) ev.pin = secrets.pin;
              if (!ev.doorCredential && secrets.doorCredential) ev.doorCredential = secrets.doorCredential;
            }
            return ev;
          }),
        }),
      });
      if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
      data = await res.json();
      // Malformed 200 acks nothing: entries stay queued as
      // failed (catch below), never dropped or double-counted.
      if (!Array.isArray(data?.accepted) || !Array.isArray(data?.rejected) ||
          !data.accepted.every((a) => typeof a?.operationId === "string") ||
          !data.rejected.every((r) => typeof r?.operationId === "string")) {
        throw new Error("Sync shape");
      }
    } catch (err) {
      markEntries(new Set(batch.map((e) => e.operationId)), (e) => ({
        ...e, state: "failed", attempts: e.attempts + 1,
        lastError: err instanceof Error ? err.message : "Sync failed",
      }));
      throw err;
    }
    const summary = summarizeSync(data);
    result.accepted += summary.accepted;
    result.duplicates += summary.duplicates;
    result.conflicts.push(...summary.conflicts);
    const acked = new Set(data.accepted.map((a) => a.operationId));
    const permanent = new Map(
      data.rejected.filter((r) => r.permanent).map((r) => [r.operationId, r]),
    );
    const transient = new Map(
      data.rejected.filter((r) => !r.permanent).map((r) => [r.operationId, r]),
    );
    result.rejected += permanent.size;
    result.failed += transient.size;
    saveOutbox(
      loadOutbox()
        .filter((e) => !acked.has(e.operationId))
        .map((e) => {
          const refusal = permanent.get(e.operationId);
          if (refusal) {
            return { ...e, state: "rejected" as const, lastError: refusal.error ?? refusal.reason };
          }
          const retry = transient.get(e.operationId);
          if (retry) {
            return {
              ...e, state: "failed" as const, attempts: e.attempts + 1,
              lastError: retry.error ?? retry.reason,
            };
          }
          return e;
        }),
    );
    // A batch the server neither acked nor refused would loop
    // forever — treat unmentioned entries as failed and stop.
    const mentioned = new Set([...acked, ...permanent.keys(), ...transient.keys()]);
    if (batch.some((e) => !mentioned.has(e.operationId))) {
      markEntries(
        new Set(batch.filter((e) => !mentioned.has(e.operationId)).map((e) => e.operationId)),
        (e) => ({ ...e, state: "failed", attempts: e.attempts + 1, lastError: "NO_ACK" }),
      );
      return result;
    }
    if (transient.size > 0) return result;
  }
}
