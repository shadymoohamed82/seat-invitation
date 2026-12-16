/**
 * npm run db:backup-check -- <backup-file.json> [--max-age-hours=N]
 *
 * Read-only RPO check over an existing backup file: verifies
 * kind/version, createdAt, SHA-256 checksum and counts-vs-tables
 * (readBackup), then reports the file's age — which IS the RPO
 * if this is the newest copy — against the cadence budget
 * (default 168 h = the weekly cadence in docs/backup-drill.md).
 * Exit 1 when stale/invalid, so a scheduler/operator check can
 * fail loudly instead of a backup silently ageing. Touches no
 * database, sends nothing, prints no row data.
 */
import fs from "node:fs";
import { assessBackupFreshness, readBackup } from "../src/lib/backup";

function main(): number {
  const filePath = process.argv[2];
  if (!filePath || filePath.startsWith("--")) {
    console.error("Usage: npm run db:backup-check -- <backup-file.json> [--max-age-hours=N]");
    return 1;
  }
  const ageArg = process.argv.find((a) => a.startsWith("--max-age-hours="));
  const maxAgeHours = ageArg ? Number(ageArg.split("=")[1]) : 168;
  if (!Number.isFinite(maxAgeHours) || maxAgeHours <= 0) {
    console.error("--max-age-hours must be a positive number.");
    return 1;
  }
  let file;
  try {
    file = readBackup(filePath);
  } catch (err) {
    console.error(`BACKUP CHECK: INVALID — ${err instanceof Error ? err.message : err}`);
    return 1;
  }
  const fresh = assessBackupFreshness(file.createdAt, Date.now(), maxAgeHours);
  const rows = Object.values(file.counts).reduce((a, b) => a + b, 0);
  console.log(
    `Backup: ${filePath} (${fs.statSync(filePath).size} bytes, ` +
      `${Object.keys(file.counts).length} tables, ${rows} rows, createdAt ${file.createdAt})`,
  );
  console.log(
    `RPO if newest copy: ${fresh.ageHours === null ? "unknown" : `${fresh.ageHours.toFixed(1)} h`} ` +
      `(budget ${maxAgeHours} h) — ${fresh.code}`,
  );
  if (fresh.stale) {
    console.error("BACKUP CHECK: STALE — take a fresh backup (npm run db:backup).");
    return 1;
  }
  console.log("BACKUP CHECK: PASS");
  return 0;
}

process.exit(main());
