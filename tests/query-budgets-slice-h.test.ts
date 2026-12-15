/**
 * Slice H — query budgets for the hot routes (engineering audit).
 *
 * Shady's brief: DB problems and query-explosion risks. These tests
 * COUNT the SQL statements a hot path issues (wrapping the real
 * adapter) at a realistic scale — 60 guests, 40 pending seat-pick
 * requests, 30 seating rules, 30 keep-apart pairs — and pin the
 * budgets the slice-H fixes establish. Before the fixes, measured
 * on the same seed shape:
 * - eventVersion: 7 sequential queries per 3 s poll tick, and the
 *   invite version route paid an 8th re-querying requestsVersion.
 * - listHoldRequests: 1 + 3N; listHoldRequestsForGuest loaded the
 *   event's whole request history (1 + 3N) for one guest.
 * - listKeepApart / listSeatingRules: 1 + 2N each, fanned out with
 *   Promise.all against the pg pool (max 2 connections).
 * - Approvals flags: ~P x (10 + 4R) queries for P pending, R rules.
 * Budgets below are deliberately a little above the measured
 * post-fix counts so an innocent extra lookup does not flake the
 * suite, while any return to per-row fan-out fails loudly.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { __setDbForTests, getDb, type DbAdapter } from "@/lib/db";
import { eventVersion, eventVersionWithRequests, requestsVersion } from "@/features/events";
import {
  flagHoldRequest,
  flagHoldRequests,
  listHoldRequests,
  listHoldRequestsForGuest,
  loadInvitePayload,
} from "@/features/guests";
import { getVenue, listKeepApart, listSeatingRules, listSeats } from "@/features/seating";
import { stillOutside } from "@/features/checkin";
import { getOperatorOverview } from "@/features/access";

await useTempDb();

/** Wrap the real adapter, counting every executed statement.
 * Merge fix: ONE wrapper instance for the whole file — a fresh
 * wrapper per call is a new adapter identity, so per-adapter
 * seed-once caches (venues) legitimately re-seed and the budget
 * measures the harness, not the code. Production has one adapter. */
let sharedWrapper: DbAdapter | null = null;
let counter = { queries: 0, writes: 0 };
async function counting<T>(fn: () => Promise<T>): Promise<{ result: T; queries: number; writes: number }> {
  const real = await getDb();
  if (!sharedWrapper) {
    const wrapper: DbAdapter = {
    kind: real.kind,
    prepare(sql: string) {
      const stmt = real.prepare(sql);
      const bump = () => {
        counter.queries++;
        if (/^\s*(INSERT|UPDATE|DELETE)/i.test(sql)) counter.writes++;
      };
      return {
        run: async (...p: unknown[]) => { bump(); return stmt.run(...p); },
        get: async (...p: unknown[]) => { bump(); return stmt.get(...p); },
        all: async (...p: unknown[]) => { bump(); return stmt.all(...p); },
      };
    },
    exec: (sql: string) => real.exec(sql),
    close: async () => { /* the real adapter outlives the wrapper */ },
    };
    sharedWrapper = wrapper;
  }
  await __setDbForTests(sharedWrapper);
  await getDb(); // warm the migrated-schema probe so it is not counted
  counter = { queries: 0, writes: 0 };
  try {
    const result = await fn();
    return { result, queries: counter.queries, writes: counter.writes };
  } finally {
    await __setDbForTests(null);
  }
}

const NOW = "2027-01-01T00:00:00.000Z";

/** One event at realistic scale, seeded with direct SQL. */
async function seedScale() {
  const event = await makeEvent(`Scale ${Date.now()}-${Math.random()}`);
  const db = await getDb();
  const seats = await listSeats(event.id);
  const guestIds: string[] = [];
  for (let i = 0; i < 60; i++) {
    const id = `g-${event.id}-${i}`;
    guestIds.push(id);
    await db.prepare(
      `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, meal, approved, created_at)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?, 1, ?)`,
    ).run(id, event.id, `Guest ${i}`, `tok-${event.id}-${i}`, `CODE${i}-${event.id.slice(0, 6)}`,
      i % 3 === 0 ? "CONFIRMED" : "INVITED", i % 3 === 0 ? "Meat" : null, NOW);
  }
  for (let i = 0; i < 40; i++) {
    await db.prepare(
      `INSERT INTO seat_hold_requests (id, event_id, guest_id, seat_id, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)`,
    ).run(`r-${event.id}-${i}`, event.id, guestIds[i], seats[i % seats.length].id, NOW);
  }
  for (let i = 0; i < 30; i++) {
    await db.prepare(
      `INSERT INTO seating_rules (id, event_id, kind, guest_a_id, guest_b_id, created_at)
       VALUES (?, ?, 'must_together', ?, ?, ?)`,
    ).run(`sr-${event.id}-${i}`, event.id, guestIds[i], guestIds[i + 30], NOW);
    await db.prepare(
      `INSERT INTO keep_apart (id, event_id, guest_a_id, guest_b_id) VALUES (?, ?, ?, ?)`,
    ).run(`ka-${event.id}-${i}`, event.id, guestIds[i], guestIds[59 - i]);
  }
  return { event, guestIds, seats };
}

let seeded: Awaited<ReturnType<typeof seedScale>>;
beforeAll(async () => { seeded = await seedScale(); });

describe("slice H query budgets", () => {
  it("eventVersion is ONE statement, and carries requestsVersion with it", async () => {
    const { event } = seeded;
    const one = await counting(() => eventVersion(event.id));
    expect(one.queries).toBe(1);
    expect(one.writes).toBe(0);
    const both = await counting(() => eventVersionWithRequests(event.id));
    expect(both.queries).toBe(1);
    expect(both.result.version).toBe(one.result);
    expect(both.result.requestsVersion).toBe(await requestsVersion(event.id));
    // Deterministic: same data, same fingerprint, every tick.
    expect(await eventVersion(event.id)).toBe(one.result);
  });

  it("hold-request lists are one JOIN at any N; one guest never loads the queue", async () => {
    const { event, guestIds } = seeded;
    const all = await counting(() => listHoldRequests(event.id, "pending"));
    expect(all.result).toHaveLength(40);
    expect(all.queries).toBe(1);
    expect(all.result[0].guestName).toMatch(/^Guest /);
    expect(all.result[0].tableLabel).not.toBe("");
    const mine = await counting(() => listHoldRequestsForGuest(event.id, guestIds[0]));
    expect(mine.queries).toBe(1);
    expect(mine.result).toHaveLength(1);
    expect(mine.result[0].guestId).toBe(guestIds[0]);
  });

  it("keep-apart and seating rules are one JOIN each at any N", async () => {
    const { event } = seeded;
    const ka = await counting(() => listKeepApart(event.id));
    expect(ka.result).toHaveLength(30);
    expect(ka.queries).toBe(1);
    expect(ka.result[0].guestAName).toMatch(/^Guest /);
    const sr = await counting(() => listSeatingRules(event.id));
    expect(sr.result).toHaveLength(30);
    expect(sr.queries).toBe(1);
    expect(sr.result[0].guestBName).toMatch(/^Guest /);
  });

  it("approval flags for 40 pending x 30 rules stay bounded, and match the single path", async () => {
    const { event } = seeded;
    const pending = await listHoldRequests(event.id, "pending");
    const batch = await counting(() => flagHoldRequests(event.id, pending));
    expect(batch.result).toHaveLength(40);
    // Bounded by shared context, not by P or R (was ~40 x 130).
    expect(batch.queries).toBeLessThanOrEqual(12);
    const single = await flagHoldRequest(event.id, pending[0].guestId, pending[0].seatId);
    expect(batch.result[0]).toEqual(single);
  });

  it("invite payload stays in budget at scale", async () => {
    const { event, guestIds } = seeded;
    void guestIds;
    await counting(() => getVenue("grand-hall")); // first call seeds built-ins once
    const venue = await counting(() => getVenue("grand-hall"));
    expect(venue.queries).toBe(2); // seed-cache probe + read (merge fix); writes stay 0
    expect(venue.writes).toBe(0);
    const payload = await counting(() => loadInvitePayload(`tok-${event.id}-0`));
    expect(payload.result.kind).toBe("ok");
    expect(payload.queries).toBeLessThanOrEqual(16);
  });

  it("door still-outside and operator overview stay bounded", async () => {
    const { event } = seeded;
    const door = await counting(() => stillOutside(event.id));
    expect(door.queries).toBeLessThanOrEqual(8);
    const ops = await counting(() => getOperatorOverview());
    expect(ops.queries).toBeLessThanOrEqual(20);
  });

  it("migration 040 indexes exist and the planner uses them", async () => {
    const db = await getDb();
    const idx = await db.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'`,
    ).all();
    const names = new Set(idx.map((r) => r.name as string));
    for (const name of [
      "idx_tables_event",
      "idx_events_owner_created",
      "idx_guests_event_status_approved",
      "idx_hold_requests_guest",
      "idx_checkin_events_scanned",
    ]) {
      expect(names.has(name), name).toBe(true);
    }
    const plan = await db.prepare(
      `EXPLAIN QUERY PLAN SELECT * FROM tables WHERE event_id = ?`,
    ).all("x");
    expect(JSON.stringify(plan)).toContain("idx_tables_event");
  });
});
