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
 *
 * Scale (hardening round 2 slice B): `--guests=N` adds N synthetic
 * guests to the demo event before backup, so RTO is measured at a
 * stated scale, not extrapolated from 137 demo rows. A machine-
 * readable `DRILL_JSON {...}` line ends the output so timings can
 * be recorded without scraping prose. Temp dir lives under the
 * working tree (home disk), never os.tmpdir().
 */
import fs from "node:fs";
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
  const guestsArg = process.argv.find((a) => a.startsWith("--guests="));
  const syntheticGuests = guestsArg ? Number(guestsArg.split("=")[1]) : 0;
  if (!Number.isInteger(syntheticGuests) || syntheticGuests < 0 || syntheticGuests > 200_000) {
    console.error("--guests must be an integer between 0 and 200000.");
    process.exit(1);
  }
  const tmpRoot = path.join(process.cwd(), ".tmp-backup-drill");
  fs.mkdirSync(tmpRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmpRoot, "drill-"));
  const t0 = Date.now();
  try {
    await switchDb(path.join(dir, "source.db"));
    await migrateDatabase();
    await ensureDemoSeeded();
    if (syntheticGuests > 0) {
      const db0 = await getDb();
      const demo = rows<{ id: string }>(
        await db0.prepare("SELECT id FROM events LIMIT 1").all(),
      )[0];
      const now = new Date().toISOString();
      // Batched multi-row inserts, same 900-param cap as restore.
      for (let start = 0; start < syntheticGuests; start += 200) {
        const n = Math.min(200, syntheticGuests - start);
        const tuples: string[] = [];
        const values: unknown[] = [];
        for (let k = 0; k < n; k++) {
          tuples.push("(?, ?, ?, ?)");
          values.push(`drill-guest-${start + k}`, demo.id, `Drill Guest ${start + k}`, now);
        }
        await db0.prepare(
          `INSERT INTO guests (id, event_id, name, created_at) VALUES ${tuples.join(", ")}`,
        ).run(...values);
      }
    }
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
    console.log(`DRILL_JSON ${JSON.stringify({
      syntheticGuests,
      tables: Object.keys(file.counts).length,
      rows: totalRows,
      backupBytes: fs.statSync(backupPath).size,
      seedMigrateMs: tSeed - t0,
      backupMs: tBackup - tSeed,
      restoreVerifyMs: tRestore - tBackup,
      totalMs: tRestore - t0,
      verified: report.verified,
    })}`);
    if (!report.verified || events < 1) process.exit(1);
    console.log("BACKUP DRILL: PASS");
  } finally {
    await closeDb().catch(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  // Message only: a driver error object can carry connection
  // details in its properties; logs must never hold them.
  console.error(err instanceof Error ? err.message : "failed");
  process.exit(1);
});
