/**
 * Hardening slice B — DB/PG/migrations/concurrency/booking/QR/door/
 * offline/perf/connections regression tests.
 *
 * Defects pinned here (each reproduced by reading the race, fixed
 * in this slice):
 * - A COMMIT that threw released the pg client, then
 *   withTransaction's catch issued ROLLBACK on the released client
 *   (possibly another request's connection by then) and released
 *   twice. Release is now exactly-once; a failed COMMIT/ROLLBACK
 *   destroys the client; a txHooks backup() throw after BEGIN no
 *   longer leaks one of only 2 pooled clients.
 * - The production pool had no 'error' listener: one idle client
 *   error (Neon restart) was an unhandled exception killing the
 *   process. It also had no query bound / keepAlive.
 * - One operation id raced for two different guests/events took
 *   different row locks and the loser died on the UNIQUE
 *   constraint (500) instead of replay/CONFLICT. lockOperationId
 *   serialises the id itself, first in lock order.
 * - admitWalkIn's deterministic operation id could already be
 *   claimed by another guest's check-in: the insert died on UNIQUE
 *   and every admit retry with it.
 * - confirmBooking regressed ARRIVED → CONFIRMED; declineInvitation
 *   flipped ARRIVED → DECLINED and freed the seat while
 *   checked_in_at still said the guest entered.
 * - One corrupt outbox entry read as an empty queue and the next
 *   append overwrote storage, silently losing every unsynced scan;
 *   duplicate operation ids were kept twice. Concurrent drains
 *   (online + interval + focus) sent the same batch twice.
 * - Migration re-runs opened a locked transaction per applied
 *   version (42 to learn nothing was pending) and discovered
 *   checksum drift only after newer pending DDL had landed.
 * - Migration 042: remaining FK/cascade columns had no leading
 *   index (guest delete scanned every event's keep-apart/rules).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { useTempDb, makeEvent } from "./setup";
import {
  createPgAdapter,
  createPgPool,
  getDb,
  lockOperationId,
  rows,
  type DbAdapter,
  type PgPoolLike,
} from "@/lib/db";
import { applyMigrations } from "@/lib/migrations";
import { saveGuests, getGuestById } from "@/features/guests";
import { checkIn } from "@/features/checkin";
import { admitWalkIn, recordWalkIn, OperationConflictError } from "@/features/door-rush";
import {
  confirmBooking,
  declineInvitation,
  holdSeat,
  listSeats,
} from "@/features/seating";
import { drainOutbox, loadOutbox, queueCheckIn } from "@/lib/checkin-queue";
import { newId, newOperationId } from "@/lib/tokens";

await useTempDb();

const SCAN_AT = "2027-03-12T19:02:00.000Z";
const CODE = "QW-XR95-PP";

/* ------------------------------------------------------------------ */
/* pg transaction client lifecycle                                     */
/* ------------------------------------------------------------------ */

interface TxSeam {
  beginTx(): Promise<{
    commit(): Promise<void>;
    rollback(): Promise<void>;
  }>;
}

function fakePool(commitError: Error | null) {
  const queries: string[] = [];
  const releases: (Error | undefined)[] = [];
  const client = {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql === "COMMIT" && commitError) throw commitError;
      return { rows: [], rowCount: 0 };
    },
    release: (error?: Error) => {
      releases.push(error);
    },
  };
  const pool: PgPoolLike = {
    query: async () => ({ rows: [], rowCount: 0 }),
    connect: async () => client,
    end: async () => undefined,
  };
  return { pool, queries, releases };
}

describe("pg tx client lifecycle (slice B)", () => {
  it("failed COMMIT destroys the client once; rollback after it issues no ROLLBACK and no second release", async () => {
    const boom = new Error("connection terminated during COMMIT");
    const { pool, queries, releases } = fakePool(boom);
    const adapter = createPgAdapter(pool) as unknown as TxSeam;
    const tx = await adapter.beginTx();
    await expect(tx.commit()).rejects.toThrow(/COMMIT/);
    // withTransaction's catch path:
    await tx.rollback();
    expect(queries).toEqual(["BEGIN", "COMMIT"]);
    expect(releases).toEqual([boom]);
  });

  it("successful commit releases once and rollback-after-commit is a no-op", async () => {
    const { pool, queries, releases } = fakePool(null);
    const adapter = createPgAdapter(pool) as unknown as TxSeam;
    const tx = await adapter.beginTx();
    await tx.commit();
    await tx.rollback();
    expect(queries).toEqual(["BEGIN", "COMMIT"]);
    expect(releases).toEqual([undefined]);
  });

  it("a txHooks backup() throw after BEGIN destroys the client instead of leaking it", async () => {
    const { pool, releases } = fakePool(null);
    const adapter = createPgAdapter(pool, {
      txHooks: {
        backup: () => {
          throw new Error("snapshot failed");
        },
        restore: () => undefined,
      },
    }) as unknown as TxSeam;
    await expect(adapter.beginTx()).rejects.toThrow(/snapshot failed/);
    expect(releases).toHaveLength(1);
    expect(releases[0]).toBeInstanceOf(Error);
  });

  it("production pool survives idle-client errors and bounds hung queries", async () => {
    const pool = createPgPool("postgresql://user:pass@127.0.0.1:1/db");
    try {
      expect(pool.listenerCount("error")).toBeGreaterThan(0);
      const opts = (pool as unknown as { options: Record<string, unknown> }).options;
      expect(opts.max).toBe(2);
      expect(opts.keepAlive).toBe(true);
      expect(opts.query_timeout).toBe(120000);
      // Emitting must not throw (unhandled 'error' would kill Node).
      pool.emit("error", new Error("idle client dropped"));
    } finally {
      await pool.end();
    }
  });
});

describe("lockOperationId (slice B)", () => {
  function fakeTx(impl: (sql: string, params: unknown[]) => Promise<unknown>) {
    const seen: { sql: string; params: unknown[] }[] = [];
    const tx = {
      kind: "pg",
      prepare: (sql: string) => ({
        get: async (...params: unknown[]) => {
          seen.push({ sql, params });
          return impl(sql, params);
        },
        run: async () => ({ changes: 0 }),
        all: async () => [],
      }),
      exec: async () => undefined,
      close: async () => undefined,
    } as unknown as DbAdapter;
    return { tx, seen };
  }

  it("takes a namespaced advisory xact lock keyed by a stable hash of the id", async () => {
    const { tx, seen } = fakeTx(async () => ({}));
    await lockOperationId(tx, "op-123");
    await lockOperationId(tx, "op-123");
    await lockOperationId(tx, "op-124");
    expect(seen[0]!.sql).toContain("pg_advisory_xact_lock(727272, ?::integer)");
    expect(seen[0]!.params).toEqual(seen[1]!.params);
    expect(seen[0]!.params).not.toEqual(seen[2]!.params);
    expect(Number.isInteger(seen[0]!.params[0])).toBe(true);
  });

  it("swallows only pg-mem's missing-function error, rethrows the rest", async () => {
    const missing = fakeTx(async () => {
      throw new Error("ERROR: function pg_advisory_xact_lock(integer,integer) does not exist");
    });
    await expect(lockOperationId(missing.tx, "op-x")).resolves.toBeUndefined();
    const real = fakeTx(async () => {
      throw new Error("deadlock detected");
    });
    await expect(lockOperationId(real.tx, "op-x")).rejects.toThrow(/deadlock/);
  });

  it("is a no-op on SQLite (BEGIN IMMEDIATE already serialises)", async () => {
    const tx = {
      kind: "sqlite",
      prepare: () => {
        throw new Error("must not query");
      },
    } as unknown as DbAdapter;
    await expect(lockOperationId(tx, "op-x")).resolves.toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/* Booking / door state regressions                                    */
/* ------------------------------------------------------------------ */

describe("ARRIVED is terminal for confirm/decline (slice B)", () => {
  it("re-confirm keeps ARRIVED; decline after arrival frees nothing", async () => {
    const event = await makeEvent(`HardB Arrived ${Date.now()}`);
    const [guest] = await saveGuests(event.id, [{ name: "Arrived Guest", partySize: 1 }]);
    const seat = (await listSeats(event.id)).find((s) => s.status === "FREE")!;
    await holdSeat(guest.id, seat.id);
    await confirmBooking(guest.id, "Meat", null);
    const entered = await checkIn({
      operationId: newOperationId(),
      code: guest.entryCode!,
      scannedAt: SCAN_AT,
      eventId: event.id,
    });
    expect(entered.ok).toBe(true);
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");

    await confirmBooking(guest.id, "Meat", null);
    expect((await getGuestById(guest.id))?.status).toBe("ARRIVED");

    await declineInvitation(guest.id);
    const after = await getGuestById(guest.id);
    expect(after?.status).toBe("ARRIVED");
    expect(after?.checkedInAt).toBe(SCAN_AT);
    const db = await getDb();
    const bookings = rows<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).all(guest.id),
    );
    expect(bookings[0]!.n).toBe(1);
  });

  it("admitWalkIn answers CONFLICT (not a UNIQUE 500) when its operation id was claimed by another guest", async () => {
    const event = await makeEvent(`HardB Admit ${Date.now()}`);
    const walkin = await recordWalkIn(event.id, {
      name: "Pending Walkin",
      partySize: 1,
      operationId: newOperationId(),
      scannedAt: SCAN_AT,
    });
    expect(walkin.outcome).toBe("pending");
    const [other] = await saveGuests(event.id, [{ name: "Other Guest", partySize: 1 }]);
    const db = await getDb();
    await db
      .prepare(
        `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label, method)
         VALUES (?, ?, ?, ?, ?, 'door', 'qr')`,
      )
      .run(newId(), other.id, `walkin-admit-${walkin.guestId}`, SCAN_AT, SCAN_AT);
    await expect(admitWalkIn(event.id, walkin.guestId)).rejects.toBeInstanceOf(
      OperationConflictError,
    );
    // Rolled back: the walk-in was not half-admitted.
    expect((await getGuestById(walkin.guestId))?.status).not.toBe("ARRIVED");
  });
});

/* ------------------------------------------------------------------ */
/* Offline outbox                                                      */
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

describe("outbox corruption + single-flight drain (slice B)", () => {
  afterEach(() => {
    delete (globalThis as unknown as { window?: unknown }).window;
    vi.restoreAllMocks();
  });

  it("one corrupt entry does not nuke the queue; duplicates keep the first", () => {
    const store = installStorage();
    const good = {
      operationId: "op-good",
      code: CODE,
      scannedAt: SCAN_AT,
      state: "pending",
      attempts: 0,
    };
    store.set(
      "seat-invitation:checkin-outbox",
      JSON.stringify([
        null,
        "junk",
        { code: CODE, scannedAt: SCAN_AT },
        good,
        { ...good, state: "failed", attempts: 3 },
        { operationId: "op-two", code: CODE, scannedAt: SCAN_AT, attempts: "x", lastError: 42 },
      ]),
    );
    const outbox = loadOutbox();
    expect(outbox.map((e) => e.operationId)).toEqual(["op-good", "op-two"]);
    expect(outbox[0]!.state).toBe("pending");
    expect(outbox[1]!.attempts).toBe(0);
    expect(outbox[1]!.lastError).toBeUndefined();
    // The next append preserves the survivors instead of overwriting.
    queueCheckIn(CODE, "door");
    expect(loadOutbox()).toHaveLength(3);
  });

  it("concurrent drains share one flight — the batch is sent once", async () => {
    installStorage();
    queueCheckIn(CODE, "door");
    queueCheckIn(CODE, "door");
    let fetches = 0;
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      fetches++;
      await new Promise((r) => setTimeout(r, 20));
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
    const [a, b] = await Promise.all([drainOutbox(), drainOutbox()]);
    expect(fetches).toBe(1);
    expect(a.accepted).toBe(2);
    expect(b.accepted).toBe(2);
    expect(loadOutbox()).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* Migrations                                                          */
/* ------------------------------------------------------------------ */

describe("migration runner + 042 indexes (slice B)", () => {
  it("042 FK/cascade indexes exist and the planner uses them", async () => {
    const db = await getDb();
    const idx = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all();
    const names = new Set(idx.map((r) => r.name as string));
    for (const name of [
      "idx_keep_apart_guest_a",
      "idx_keep_apart_guest_b",
      "idx_seating_rules_guest_a",
      "idx_seating_rules_guest_b",
      "idx_activation_requests_account",
      "idx_workspace_invites_invited_by",
      "idx_workspaces_created_by",
      "idx_halls_photo_hash",
      "idx_support_grants_target",
      "idx_hall_event_keys_owner",
      "idx_auth_verifications_expires",
    ]) {
      expect(names.has(name), name).toBe(true);
    }
    const plan = await db
      .prepare("EXPLAIN QUERY PLAN SELECT * FROM keep_apart WHERE guest_a_id = ?")
      .all("x");
    expect(JSON.stringify(plan)).toContain("idx_keep_apart_guest_a");
  });

  it("a no-op re-run reports everything already applied, applying nothing", async () => {
    const report = await applyMigrations(await getDb());
    expect(report.applied).toEqual([]);
    expect(report.skipped).toEqual([]);
    expect(report.alreadyApplied).toContain("042");
    expect(report.alreadyApplied).toContain("000");
  });

  it("checksum drift stops the run BEFORE newer pending DDL lands", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-mig-hardb-"));
    fs.writeFileSync(path.join(dir, "900-hardb-a.sql"), "CREATE TABLE hardb_a (id TEXT);");
    const first = await applyMigrations(await getDb(), { migrationsDir: dir });
    expect(first.applied).toEqual(["900"]);
    // Drift the shipped file AND add a pending one: the pending
    // table must NOT be created by the refused run.
    fs.writeFileSync(path.join(dir, "900-hardb-a.sql"), "CREATE TABLE hardb_a (id TEXT, x TEXT);");
    fs.writeFileSync(path.join(dir, "901-hardb-b.sql"), "CREATE TABLE hardb_b (id TEXT);");
    await expect(applyMigrations(await getDb(), { migrationsDir: dir })).rejects.toThrow(
      /checksum mismatch/,
    );
    const db = await getDb();
    const tables = await db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'hardb_b'")
      .all();
    expect(tables).toHaveLength(0);
  });
});
