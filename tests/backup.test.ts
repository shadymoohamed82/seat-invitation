/**
 * v2.7 — backup + restore: dump a database, restore it into a
 * scratch database, and verify the data matches exactly. Also: a
 * corrupt backup is refused, and restoring into a database that
 * already holds events is refused without --force.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { useTempDb, makeEvent } from "./setup";
import { saveGuests } from "@/features/guests";
import { closeDb } from "@/lib/db";
import { dumpDatabase, readBackup, restoreDatabase, writeBackup } from "@/lib/backup";

await useTempDb();

describe("backup and restore", () => {
  it("round-trips a database: dump → restore into scratch → same counts and checksum", async () => {
    const event = await makeEvent(`Backup ${Date.now()}`);
    await saveGuests(event.id, [
      { name: "Sara", partySize: 2 },
      { name: "Omar", partySize: 1 },
    ]);
    const file = await dumpDatabase();
    expect(file.kind).toBe("seat-invitation-backup");
    expect(file.counts.events).toBeGreaterThanOrEqual(1);
    expect(file.counts.guests).toBe(2);
    expect(file.checksum).toMatch(/^[0-9a-f]{64}$/);

    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seat-backup-"));
    const backupPath = path.join(tmp, "backup.json");
    writeBackup(file, backupPath);
    const read = readBackup(backupPath);
    expect(read.checksum).toBe(file.checksum);

    // Restore into a FRESH database (a different temp file).
    await closeDb();
    const scratch = path.join(tmp, "scratch.db");
    process.env.DATABASE_PATH = scratch;
    const report = await restoreDatabase(read);
    expect(report.verified).toBe(true);
    expect(report.mismatches).toEqual([]);
    expect(report.restored.guests).toBe(2);
    // The restored database really holds the data.
    const again = await dumpDatabase();
    expect(again.checksum).toBe(file.checksum);
    expect(again.counts).toEqual(file.counts);
  });

  it("refuses a backup whose checksum does not match (edited/corrupt file)", async () => {
    const file = await dumpDatabase();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "seat-backup-"));
    const backupPath = path.join(tmp, "backup.json");
    writeBackup(file, backupPath);
    const edited = JSON.parse(fs.readFileSync(backupPath, "utf8")) as Record<string, unknown>;
    (edited.tables as Record<string, unknown[]>).guests = [];
    fs.writeFileSync(backupPath, JSON.stringify(edited), "utf8");
    expect(() => readBackup(backupPath)).toThrow(/checksum mismatch/);
  });

  it("refuses to restore into a database that already holds events", async () => {
    const file = await dumpDatabase();
    // The current temp DB holds events (makeEvent above ran in this
    // file's DB) — restore without force must refuse.
    await expect(restoreDatabase(file)).rejects.toThrow(/already holds events/);
    await restoreDatabase(file, { force: true });
  });
});
