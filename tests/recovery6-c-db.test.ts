/**
 * Recovery6 lane C — DB hot-path defects, fail-first:
 * 1. restoreGuest loaded EVERY tenant's tombstone snapshots
 *    (`SELECT * FROM deleted_guests`, unscoped) on each undo.
 *    It must scope by event (both callers know the event) and the
 *    tombstone tables need event_id indexes (migration 055) so
 *    undo / event-delete / erasure never scan the platform.
 * 2. buildAccountExport issued ~15 queries PER owned event plus
 *    per-venue and per-hall/setup loops (N+1 against a pool of 2).
 *    Query count must stay flat as events grow.
 */
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { __setDbForTests, getDb, rows, type DbAdapter } from "@/lib/db";
import { createAccount } from "@/lib/host-accounts";
import { buildAccountExport } from "@/features/account-data";
import { removeGuest, restoreGuest } from "@/features/guests";
import { useTempDb } from "./setup";

await useTempDb();

let sharedWrapper: DbAdapter | null = null;
let captured: string[] = [];
async function capturing<T>(fn: () => Promise<T>): Promise<{ result: T; sql: string[] }> {
  const real = await getDb();
  if (!sharedWrapper) {
    sharedWrapper = {
      kind: real.kind,
      prepare(sql: string) {
        const stmt = real.prepare(sql);
        const bump = () => captured.push(sql);
        return {
          run: async (...p: unknown[]) => { bump(); return stmt.run(...p); },
          get: async (...p: unknown[]) => { bump(); return stmt.get(...p); },
          all: async (...p: unknown[]) => { bump(); return stmt.all(...p); },
        };
      },
      exec: (sql: string) => real.exec(sql),
      close: async () => { /* real adapter outlives wrapper */ },
    };
  }
  await __setDbForTests(sharedWrapper);
  await getDb();
  captured = [];
  try {
    const result = await fn();
    return { result, sql: captured };
  } finally {
    await __setDbForTests(null);
  }
}

async function plantEvent(accountId: string, marker: string): Promise<string> {
  const db = await getDb();
  const eventId = `evt-${marker}-${randomUUID()}`;
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO events (id, name, date, venue_id, link_mode, meal_options,
       invite_text, theme_override, host_secret_hash, custom_questions, status,
       created_at, owner_account_id, door_mode)
     VALUES (?, ?, '2027-06-01T19:00:00', NULL, 'general', '[]', '', '{}',
       'hash', '[]', 'active', ?, ?, 'name-list')`,
  ).run(eventId, `Night ${marker}`, now, accountId);
  await db.prepare(
    `INSERT INTO guests (id, event_id, name, party_size, token, entry_code,
       status, phone, answers, created_at)
     VALUES (?, ?, ?, 2, ?, ?, 'INVITED', NULL, '{}', ?)`,
  ).run(`gst-${marker}-${randomUUID()}`, eventId, `Guest ${marker}`,
    `tok-${marker}-${randomUUID()}`,
    String(100000 + Math.floor(Math.random() * 899999)) + marker.length, now);
  return eventId;
}

describe("recovery6-c db", () => {
  it("migration 055 indexes tombstones by event (SEARCH, not SCAN)", async () => {
    const db = await getDb();
    const idx = rows<{ name: string }>(await db.prepare(
      `SELECT name FROM sqlite_master WHERE type = 'index'
        AND name IN ('idx_deleted_guests_event', 'idx_deleted_invites_event')`,
    ).all()).map((r) => r.name).sort();
    expect(idx).toEqual(["idx_deleted_guests_event", "idx_deleted_invites_event"]);
    for (const table of ["deleted_guests", "deleted_event_invites"]) {
      const plan = rows<{ detail: string }>(await db.prepare(
        `EXPLAIN QUERY PLAN SELECT token FROM ${table} WHERE event_id = ?`,
      ).all("evt-x")).map((r) => r.detail).join(" ");
      expect(plan, table).toContain("SEARCH");
      expect(plan, table).not.toContain(`SCAN ${table}`);
    }
  });

  it("restoreGuest scopes the tombstone lookup by event, never unscoped", async () => {
    const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
    const eventId = await plantEvent(account.id, "undo");
    const db = await getDb();
    const guest = rows<{ id: string }>(await db.prepare(
      `SELECT id FROM guests WHERE event_id = ?`,
    ).all(eventId))[0];
    await removeGuest(guest.id);
    const { result, sql } = await capturing(() => restoreGuest(guest.id, eventId));
    expect(result).toBe(true);
    const tombstoneReads = sql.filter((s) => /FROM deleted_guests/i.test(s) && /SELECT/i.test(s));
    expect(tombstoneReads.length).toBeGreaterThan(0);
    for (const s of tombstoneReads) expect(s).toMatch(/WHERE[^)]*event_id\s*=\s*\?/i);
    // Restored exactly once; a second undo finds nothing.
    expect(await restoreGuest(guest.id, eventId)).toBe(false);
  });

  it("account export query count stays flat as owned events grow", async () => {
    const { account } = await createAccount(`${randomUUID()}@example.com`, "correct-horse-battery");
    for (let i = 0; i < 6; i++) await plantEvent(account.id, `exp${i}`);
    const { result, sql } = await capturing(() => buildAccountExport(account.id));
    expect(result.counts.events).toBe(6);
    expect(result.counts.guests).toBe(6);
    // Pre-fix: ~15/event + account tail ≈ 110. Batched: fixed tail.
    expect(sql.length).toBeLessThanOrEqual(45);
  });
});
