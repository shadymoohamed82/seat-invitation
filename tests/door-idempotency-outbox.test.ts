/**
 * Notes round 2 (Shady 2026-12-13) — two PROVEN door defects.
 *
 * DEFECT 1 (src/lib/checkin.ts): replaying an operationId returned the
 * stored result without comparing the payload, despite the module
 * header promising "Same id + different content is a 409". Reusing an
 * id with a DIFFERENT guest's QR therefore answered ok for the first
 * guest and never checked the second in. Fix: payload identity =
 * resolved guest + method + event scope (scannedAt/deviceLabel are
 * metadata — the walk-in replay precedent already treats a retry
 * stamped a minute later as the same operation; the PIN is a
 * credential and is never compared or stored). Mismatch → CONFLICT,
 * mapped to HTTP 409 on scan/manual routes and a permanent rejection
 * in batch sync. The walk-in store had the same hole (sibling copy):
 * same id + different name/party/event must conflict too, and an id
 * cannot cross between scan and walk-in.
 *
 * DEFECT 2 (src/lib/checkin-queue.ts): saveOutbox sliced to the last
 * 200 entries, silently dropping the OLDEST unsynced scans — and the
 * sync schema caps a batch at 200, so a bigger queue could never
 * drain anyway. Fix: nothing unsynced is ever dropped; 200 becomes a
 * visible warning threshold + the drain batch size; entries carry a
 * state (pending / failed / rejected) that survives reopen; only a
 * server ack deletes an entry; permanent rejections stay visible
 * until the operator explicitly dismisses them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { checkIn, syncCheckIns } from "@/features/checkin";
import { holdSeat, confirmBooking, listSeats } from "@/features/seating";
import { newOperationId } from "@/lib/tokens";
import { getDb, rows } from "@/lib/db";
import { POST as scanRoute } from "@/app/api/checkin/route";
import { recordWalkIn } from "@/features/door-rush";
import {
  drainOutbox,
  loadOutbox,
  queueCheckIn,
} from "@/lib/checkin-queue";

await useTempDb();

const SCAN_AT = "2027-03-12T19:02:00.000Z";

async function confirmedGuest(eventId: string, name: string) {
  const [guest] = await saveGuests(eventId, [{ name, partySize: 1 }]);
  const seat = (await listSeats(eventId)).find((s) => s.status === "FREE")!;
  await holdSeat(guest.id, seat.id);
  await confirmBooking(guest.id, "Meat", null);
  return guest;
}

async function checkinEventCount(operationId: string): Promise<number> {
  const db = await getDb();
  return rows<{ n: number }>(
    await db
      .prepare(`SELECT COUNT(*) AS n FROM checkin_events WHERE operation_id = ?`)
      .all(operationId),
  )[0]!.n;
}

describe("defect 1: operationId reuse with a different payload is a conflict", () => {
  let eventId: string;
  let guestA: Awaited<ReturnType<typeof confirmedGuest>>;
  let guestB: Awaited<ReturnType<typeof confirmedGuest>>;

  beforeEach(async () => {
    const event = await makeEvent(`Idem ${Date.now()}-${Math.random()}`);
    eventId = event.id;
    guestA = await confirmedGuest(eventId, "Guest A");
    guestB = await confirmedGuest(eventId, "Guest B");
  });

  it("same id + different QR → CONFLICT, second guest NOT checked in", async () => {
    const operationId = newOperationId();
    const first = await checkIn({ operationId, code: guestA.entryCode!, scannedAt: SCAN_AT, eventId });
    expect(first.ok).toBe(true);
    const reused = await checkIn({ operationId, code: guestB.entryCode!, scannedAt: SCAN_AT, eventId });
    expect(reused.ok).toBe(false);
    if (!reused.ok) expect(reused.error).toBe("CONFLICT");
    expect(await checkinEventCount(operationId)).toBe(1);
    // Guest B is still outside: a fresh operation checks them in as
    // a FIRST entry, not "already entered".
    const fresh = await checkIn({ operationId: newOperationId(), code: guestB.entryCode!, scannedAt: SCAN_AT, eventId });
    expect(fresh.ok && !fresh.alreadyEntered).toBe(true);
  });

  it("same id + same payload → true idempotent replay of the original result", async () => {
    const operationId = newOperationId();
    const first = await checkIn({ operationId, code: guestA.entryCode!, scannedAt: SCAN_AT, eventId });
    const replay = await checkIn({ operationId, code: guestA.entryCode!, scannedAt: SCAN_AT, eventId });
    expect(first.ok && replay.ok).toBe(true);
    if (first.ok && replay.ok) {
      expect(replay.guestId).toBe(first.guestId);
      expect(replay.enteredAt).toBe(first.enteredAt);
      expect(replay.alreadyEntered).toBe(true);
    }
    expect(await checkinEventCount(operationId)).toBe(1);
  });

  it("same id + same guest but different method → CONFLICT", async () => {
    const operationId = newOperationId();
    await checkIn({ operationId, code: guestA.entryCode!, method: "qr", scannedAt: SCAN_AT, eventId });
    const reused = await checkIn({ operationId, code: guestA.entryCode!, method: "typed-code", scannedAt: SCAN_AT, eventId });
    expect(reused.ok).toBe(false);
    if (!reused.ok) expect(reused.error).toBe("CONFLICT");
  });

  it("same id + unknown code → CONFLICT (not the first guest's ok, not NOT_FOUND)", async () => {
    const operationId = newOperationId();
    await checkIn({ operationId, code: guestA.entryCode!, scannedAt: SCAN_AT, eventId });
    const reused = await checkIn({ operationId, code: "ML-XXXX-XX", scannedAt: SCAN_AT, eventId });
    expect(reused.ok).toBe(false);
    if (!reused.ok) expect(reused.error).toBe("CONFLICT");
  });

  it("concurrent duplicates with the same id+payload → exactly one check-in", async () => {
    const operationId = newOperationId();
    const payload = { operationId, code: guestA.entryCode!, scannedAt: SCAN_AT, eventId };
    const results = await Promise.all([checkIn(payload), checkIn(payload), checkIn(payload)]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && !r.alreadyEntered)).toHaveLength(1);
    expect(await checkinEventCount(operationId)).toBe(1);
  });

  it("concurrent same id, two different guests → one ok, one CONFLICT, one row", async () => {
    const operationId = newOperationId();
    const results = await Promise.all([
      checkIn({ operationId, code: guestA.entryCode!, scannedAt: SCAN_AT, eventId }),
      checkIn({ operationId, code: guestB.entryCode!, scannedAt: SCAN_AT, eventId }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error === "CONFLICT")).toHaveLength(1);
    expect(await checkinEventCount(operationId)).toBe(1);
  });

  it("batch sync: id reuse with a different payload is a PERMANENT rejection", async () => {
    const operationId = newOperationId();
    await checkIn({ operationId, code: guestA.entryCode!, scannedAt: SCAN_AT, eventId });
    const { accepted, rejected } = await syncCheckIns([
      { operationId, code: guestB.entryCode!, scannedAt: SCAN_AT, eventId },
    ]);
    expect(accepted).toHaveLength(0);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.error).toBe("CONFLICT");
    expect(rejected[0]!.permanent).toBe(true);
  });

  it("HTTP: scan route answers 409 CONFLICT on id reuse with a different QR", async () => {
    const operationId = newOperationId();
    const post = (code: string) =>
      scanRoute(
        new Request("http://localhost/api/checkin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ operationId, code, scannedAt: SCAN_AT, eventId }),
        }) as never,
      );
    expect((await post(guestA.entryCode!)).status).toBe(200);
    const reused = await post(guestB.entryCode!);
    expect(reused.status).toBe(409);
    expect((await reused.json()).code).toBe("CONFLICT");
    // Identical replay over HTTP still answers the original result.
    expect((await post(guestA.entryCode!)).status).toBe(200);
  });

  it("walk-in sibling: same id + different name/party conflicts; identical replays", async () => {
    const operationId = newOperationId();
    const first = await recordWalkIn(eventId, {
      name: "Walk In One", partySize: 2, operationId, scannedAt: SCAN_AT,
    });
    const replay = await recordWalkIn(eventId, {
      name: "Walk In One", partySize: 2, operationId, scannedAt: SCAN_AT,
    });
    expect(replay.guestId).toBe(first.guestId);
    expect(replay.replayed).toBe(true);
    await expect(
      recordWalkIn(eventId, { name: "Someone Else", partySize: 2, operationId, scannedAt: SCAN_AT }),
    ).rejects.toThrow(/CONFLICT|different/i);
    await expect(
      recordWalkIn(eventId, { name: "Walk In One", partySize: 5, operationId, scannedAt: SCAN_AT }),
    ).rejects.toThrow(/CONFLICT|different/i);
  });

  it("an id cannot cross between scan and walk-in", async () => {
    const scanOp = newOperationId();
    await checkIn({ operationId: scanOp, code: guestA.entryCode!, scannedAt: SCAN_AT, eventId });
    await expect(
      recordWalkIn(eventId, { name: "Cross Over", partySize: 1, operationId: scanOp, scannedAt: SCAN_AT }),
    ).rejects.toThrow(/CONFLICT|different/i);

    const walkOp = newOperationId();
    await recordWalkIn(eventId, { name: "Pending Walker", partySize: 1, operationId: walkOp, scannedAt: SCAN_AT });
    const crossed = await checkIn({ operationId: walkOp, code: guestB.entryCode!, scannedAt: SCAN_AT, eventId });
    expect(crossed.ok).toBe(false);
    if (!crossed.ok) expect(crossed.error).toBe("CONFLICT");
  });
});

/* ------------------------------------------------------------------ */
/* Defect 2 — the device outbox                                        */
/* ------------------------------------------------------------------ */

function installStorage(store = new Map<string, string>()) {
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };
  return store;
}

const CODE = "QW-XR95-PP";

describe("defect 2: the outbox never silently drops unsynced scans", () => {
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    vi.restoreAllMocks();
  });

  it("enqueue beyond the old 200 cap: zero loss, oldest still first (FIFO)", () => {
    installStorage();
    const queued = Array.from({ length: 250 }, () => queueCheckIn(CODE, "door"));
    const outbox = loadOutbox();
    expect(outbox).toHaveLength(250);
    expect(outbox[0]!.operationId).toBe(queued[0]!.operationId);
    expect(outbox[249]!.operationId).toBe(queued[249]!.operationId);
  });

  it("pending ops survive a reopen (fresh read from persisted storage)", () => {
    const store = installStorage();
    const queued = Array.from({ length: 205 }, () => queueCheckIn(CODE, "door"));
    // Simulate closing and reopening the door page: only the
    // persisted bytes carry over.
    installStorage(store);
    const outbox = loadOutbox();
    expect(outbox).toHaveLength(205);
    expect(outbox.map((e) => e.operationId)).toEqual(queued.map((e) => e.operationId));
  });

  it("drain sends batches the sync schema accepts (≤200) and deletes only after ack", async () => {
    installStorage();
    Array.from({ length: 250 }, () => queueCheckIn(CODE, "door"));
    const batchSizes: number[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      const events = JSON.parse(init.body).events as { operationId: string }[];
      batchSizes.push(events.length);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          accepted: events.map((e) => ({ operationId: e.operationId, result: { ok: true } })),
          rejected: [],
        }),
      };
    });
    const res = await drainOutbox();
    expect(batchSizes).toEqual([200, 50]);
    expect(res.accepted).toBe(250);
    expect(loadOutbox()).toHaveLength(0);
  });

  it("a permanently rejected entry is NOT deleted — it stays visible as rejected", async () => {
    installStorage();
    const queued = queueCheckIn(CODE, "door");
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        accepted: [],
        rejected: [{ operationId: queued.operationId, reason: "Unknown entry code", error: "NOT_FOUND", permanent: true }],
      }),
    }));
    await drainOutbox();
    const outbox = loadOutbox() as { operationId: string; state?: string }[];
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.state).toBe("rejected");
  });

  it("a transient sync failure keeps entries, marked failed, and a later drain succeeds", async () => {
    installStorage();
    queueCheckIn(CODE, "door");
    queueCheckIn(CODE, "door");
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 503, json: async () => ({}) }));
    await expect(drainOutbox()).rejects.toThrow(/503/);
    const afterFail = loadOutbox() as { state?: string }[];
    expect(afterFail).toHaveLength(2);
    expect(afterFail.every((e) => e.state === "failed")).toBe(true);

    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      const events = JSON.parse(init.body).events as { operationId: string }[];
      return {
        ok: true,
        status: 200,
        json: async () => ({
          accepted: events.map((e) => ({ operationId: e.operationId, result: { ok: true } })),
          rejected: [],
        }),
      };
    });
    const res = await drainOutbox();
    expect(res.accepted).toBe(2);
    expect(loadOutbox()).toHaveLength(0);
  });

  it("an entry whose code cannot be real becomes rejected, never silently dropped", async () => {
    installStorage();
    queueCheckIn("not-a-code!!", "door");
    vi.stubGlobal("fetch", async () => {
      throw new Error("fetch must not be called for an invalid-only queue");
    });
    const res = await drainOutbox();
    expect(res.invalidDropped).toBe(0);
    const outbox = loadOutbox() as { state?: string }[];
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.state).toBe("rejected");
  });
});

describe("defect 2: operator-visible state", () => {
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    vi.restoreAllMocks();
  });

  it("over the warning threshold the state says so — and still drops nothing", async () => {
    installStorage();
    const { outboxState } = await import("@/lib/checkin-queue");
    Array.from({ length: 201 }, () => queueCheckIn(CODE, "door"));
    const state = outboxState();
    expect(state.pending).toBe(201);
    expect(state.overCapacity).toBe(true);
    expect(state.total).toBe(201);
  });

  it("rejected entries leave only by explicit operator dismissal", async () => {
    installStorage();
    const { dismissRejected, outboxState } = await import("@/lib/checkin-queue");
    queueCheckIn("not-a-code!!", "door");
    queueCheckIn(CODE, "door");
    vi.stubGlobal("fetch", async () => ({ ok: false, status: 503, json: async () => ({}) }));
    await expect(drainOutbox()).rejects.toThrow(/503/);
    expect(outboxState()).toMatchObject({ rejected: 1, failed: 1, pending: 0 });
    dismissRejected();
    // The failed (unsynced) entry is untouched by dismissal.
    expect(outboxState()).toMatchObject({ rejected: 0, failed: 1, total: 1 });
  });

  it("storage quota failure keeps the scan in memory and flags persistFailed", async () => {
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
        removeItem: () => {},
      },
    };
    const { outboxState } = await import("@/lib/checkin-queue");
    const queued = queueCheckIn(CODE, "door");
    expect(loadOutbox().map((e) => e.operationId)).toEqual([queued.operationId]);
    expect(outboxState().persistFailed).toBe(true);
    // Clean the in-memory mirror for later tests in this file.
    const { dismissRejected: _d, removeFromOutbox } = await import("@/lib/checkin-queue");
    installStorage();
    removeFromOutbox(queued.operationId);
  });
});
