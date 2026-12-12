/**
 * Real VIP flag on the guest (Wave 3, Worker C — migration 007).
 *
 * Before this fix the entry card showed the gold crown for ANY
 * host-assigned guest (mode === 'assigned' was the only VIP signal),
 * so a guest seated by bulk seating or a suggestion wore a crown
 * they were never given. The crown now follows guest.isVip only,
 * set exactly when the host reserves the seat through the two-tap
 * VIP assign (assignSeatToGuest with { vip: true }).
 */
import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { useTempDb, makeEvent } from "./setup";
import {
  __setDbForTests,
  closeDb,
  getDb,
  openDb,
  row,
  rows,
  type DbAdapter,
} from "@/lib/db";
import { createPgMemAdapter } from "./pgmem";
import {
  applyMigrations,
  MIGRATIONS_DIR,
  migrateDatabase,
} from "@/lib/migrations";
import { listSeats } from "@/features/seating";
import { getGuestById, listGuests, saveGuests } from "@/features/guests";
import { assignSeatToGuest } from "@/features/seating";
import { duplicateEvent } from "@/features/events";

await useTempDb();

afterEach(async () => {
  await closeDb();
  await __setDbForTests(null);
});

function tempFile(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `seat-vip-${name}-`));
  return path.join(dir, "test.db");
}

function tempMigrationsDir(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-vip-dir-"));
  for (const f of files) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, f), path.join(dir, f));
  }
  return dir;
}

async function switchDb(file: string): Promise<void> {
  await closeDb();
  await __setDbForTests(null);
  delete process.env.DATABASE_URL;
  process.env.DATABASE_PATH = file;
}

async function isVipType(db: DbAdapter): Promise<string> {
  if (db.kind === "sqlite") {
    const cols = rows<{ name: string; type: string }>(
      await db.prepare(`PRAGMA table_info(guests)`).all(),
    );
    return cols.find((c) => c.name === "is_vip")?.type ?? "";
  }
  const r = row<{ data_type: string }>(
    await db
      .prepare(
        `SELECT data_type FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'guests' AND column_name = 'is_vip'`,
      )
      .get(),
  );
  return r?.data_type ?? "";
}

describe("migration 007: guest VIP flag", () => {
  it("007 adds is_vip INTEGER NOT NULL DEFAULT 0, old guests read false (SQLite)", async () => {
    // A pre-007 database: migrate everything except 007, create a
    // guest, then apply 007 alone — the old guest must survive with
    // is_vip 0 (no crown for an assigned guest who was never VIP).
    const file = tempFile("007-sqlite");
    await switchDb(file);
    const dir = tempMigrationsDir([
      "000-baseline.sql",
      "001-host-accounts.sql",
      "002-rate-limit-counters.sql",
      "003-scratch-cleanup.sql",
      "004-rate-limit-window-bigint.sql",
      "005-orphan-v211-live-proof.sql",
    ]);
    await applyMigrations(await openDb(), { migrationsDir: dir });
    const event = await makeEvent(`Pre007 ${Date.now()}`);
    // A pre-007 guest, written with raw SQL (saveGuests must keep
    // working on a pre-007 database — see guests.ts — but it cannot
    // set a column that does not exist yet, so the old row is built
    // by hand here, exactly as the v2.8 database holds it).
    const oldId = `pre007-${Date.now()}`;
    await (await getDb())
      .prepare(
        `INSERT INTO guests (id, event_id, name, party_size, token, entry_code, status, mode, source, approved, created_at)
         VALUES (?, ?, 'Old Guest', 1, 'tok-pre007', 'OLD-CODE', 'INVITED', 'choose', 'private', 1, ?)`,
      )
      .run(oldId, event.id, new Date().toISOString());
    expect((await getGuestById(oldId))?.isVip).toBe(false);
    fs.copyFileSync(
      path.join(MIGRATIONS_DIR, "007-guest-vip-flag.sql"),
      path.join(dir, "007-guest-vip-flag.sql"),
    );
    const report = await applyMigrations(await openDb(), { migrationsDir: dir });
    expect(report.applied).toEqual(["007"]);
    expect(await isVipType(await getDb())).toBe("INTEGER");
    expect((await getGuestById(oldId))?.isVip).toBe(false);
  });

  it("007 adds is_vip on Postgres (pg-mem)", async () => {
    // __setDbForTests already migrated this adapter (007 included):
    // assert the record + the column, the same way the 001 pg-mem
    // test does. (Re-applying a DDL migration after dropping its
    // record would fail — the column already exists.)
    const db = await createPgMemAdapter();
    await __setDbForTests(db);
    const recorded = row<{ n: number }>(
      await db.prepare(`SELECT COUNT(*) AS n FROM schema_migrations WHERE version = '007'`).get(),
    );
    expect(recorded?.n).toBe(1);
    expect(await isVipType(db)).toBe("integer");
  });

  it("007 is recorded by the full migrate run", async () => {
    const file = tempFile("007-full");
    await switchDb(file);
    const report = await migrateDatabase();
    expect(report.applied).toContain("007");
  });
});

describe("VIP assign sets the flag; other assigns do not", () => {
  it("two-tap VIP assign ({ vip: true }) sets isVip; plain assign stores 0", async () => {
    const event = await makeEvent(`VIP ${Date.now()}`);
    const [vipGuest, plainGuest] = await saveGuests(event.id, [
      { name: "VIP Guest", partySize: 1 },
      { name: "Plain Guest", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    await assignSeatToGuest(event.id, vipGuest.id, seats[0].id, { vip: true });
    await assignSeatToGuest(event.id, plainGuest.id, seats[1].id);
    const vip = await getGuestById(vipGuest.id);
    const plain = await getGuestById(plainGuest.id);
    // Both are mode 'assigned' — the mode alone must NOT distinguish
    // them; only the flag does.
    expect(vip?.mode).toBe("assigned");
    expect(plain?.mode).toBe("assigned");
    expect(vip?.isVip).toBe(true);
    expect(plain?.isVip).toBe(false);
    // The dashboard list carries the flag too (GuestView extends Guest).
    const listed = await listGuests(event.id);
    expect(listed.find((g) => g.id === vipGuest.id)?.isVip).toBe(true);
    expect(listed.find((g) => g.id === plainGuest.id)?.isVip).toBe(false);
  });

  it("a fresh guest is never VIP", async () => {
    const event = await makeEvent(`Fresh ${Date.now()}`);
    const [g] = await saveGuests(event.id, [{ name: "New Guest", partySize: 1 }]);
    expect((await getGuestById(g.id))?.isVip).toBe(false);
  });
});

describe("Duplicate carries the VIP flag with the guest", () => {
  it("a VIP guest stays VIP on the copy; a plain guest stays plain; neither keeps a seat", async () => {
    const event = await makeEvent(`DupVIP ${Date.now()}`);
    const [vipGuest, plainGuest] = await saveGuests(event.id, [
      { name: "VIP Guest", partySize: 1 },
      { name: "Plain Guest", partySize: 1 },
    ]);
    const seats = await listSeats(event.id);
    await assignSeatToGuest(event.id, vipGuest.id, seats[0].id, { vip: true });
    await assignSeatToGuest(event.id, plainGuest.id, seats[1].id);
    const { event: copy } = await duplicateEvent(event.id, {
      name: "Copy VIP",
      date: "2028-03-12T19:00:00",
      withGuests: true,
    });
    const copied = await listGuests(copy.id);
    expect(copied).toHaveLength(2);
    const copiedVip = copied.find((g) => g.name === "VIP Guest")!;
    const copiedPlain = copied.find((g) => g.name === "Plain Guest")!;
    expect(copiedVip.isVip).toBe(true);
    expect(copiedPlain.isVip).toBe(false);
    // Seats never carry over — both copied guests are unseated, and
    // the VIP flag is about the guest, not the seat they lost.
    expect(copiedVip.seats).toHaveLength(0);
    expect(copiedPlain.seats).toHaveLength(0);
    expect(copiedVip.mode).toBe("choose");
  });
});
