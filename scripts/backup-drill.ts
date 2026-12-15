/**
 * npm run db:backup-drill — prove the restore path end to end on
 * THROWAWAY scratch databases only (market-gaps2 slice A).
 *
 * What it does: creates a fresh scratch source DB, migrates + seeds
 * the demo fixture, dumps a backup, restores it into a second fresh
 * scratch DB, and verifies counts/checksum plus the demo event's
 * presence. Prints measured timings (the drill's RTO evidence).
 *
 * Safety: refuses to run when DATABASE_URL is set, so it can never
 * touch the live Neon database; both databases live in a temp dir
 * that is deleted afterwards. No live data, no test data on live.
 * Procedure + honest RTO/RPO: docs/backup-drill.md.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { __setDbForTests, closeDb, getDb, rows } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/migrations";
import { dumpDatabase, readBackup, restoreDatabase, writeBackup } from "../src/lib/backup";
import { ensureDemoSeeded } from "../src/features/events";

async function switchDb(file: string): Promise<void> {
  await closeDb();
  await __setDbForTests(null);
  process.env.DATABASE_PATH = file;
}

async function main(): Promise<void> {
  if (process.env.DATABASE_URL) {
    console.error("Refusing: DATABASE_URL is set. The drill is scratch-only, never live.");
    process.exit(1);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "seat-backup-drill-"));
  const t0 = Date.now();
  try {
    await switchDb(path.join(dir, "source.db"));
    await migrateDatabase();
    await ensureDemoSeeded();
    const tSeed = Date.now();

    const backupPath = path.join(dir, "drill-backup.json");
    const file = await dumpDatabase();
    writeBackup(file, backupPath);
    const totalRows = Object.values(file.counts).reduce((a, b) => a + b, 0);
    const tBackup = Date.now();

    await switchDb(path.join(dir, "target.db"));
    const report = await restoreDatabase(readBackup(backupPath));
    const db = await getDb();
    const events = rows<{ n: number }>(
      await db.prepare("SELECT COUNT(*) AS n FROM events").all(),
    )[0]?.n ?? 0;
    const tRestore = Date.now();

    console.log(`Drill backup: ${Object.keys(file.counts).length} tables, ${totalRows} rows, ` +
      `${fs.statSync(backupPath).size} bytes, checksum ${file.checksum.slice(0, 16)}…`);
    console.log(`Restore verified: ${report.verified}, events in target: ${events}, ` +
      `mismatches: ${report.mismatches.length}`);
    console.log(`Timings ms: seed+migrate ${tSeed - t0}, backup ${tBackup - tSeed}, ` +
      `restore+verify ${tRestore - tBackup}, total ${tRestore - t0}`);
    if (!report.verified || events < 1) process.exit(1);
    console.log("BACKUP DRILL: PASS");
  } finally {
    await closeDb().catch(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
