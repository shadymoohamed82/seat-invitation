/**
 * npm run db:restore — restore a backup JSON file into a database.
 * Usage: DATABASE_PATH=data/scratch.db npm run db:restore -- backups/2026-12-03.json
 * Refuses to restore into a database that already holds events
 * (pass --force to overwrite). Verifies counts + checksum afterwards
 * and prints the result — a restore that does not verify is a failure.
 */
import { readBackup, restoreDatabase } from "../src/lib/backup";

const filePath = process.argv[2];
if (!filePath) {
  console.error("Usage: npm run db:restore -- <backup-file.json> [--force]");
  process.exit(1);
}
const force = process.argv.includes("--force");
const file = readBackup(filePath);
const report = await restoreDatabase(file, { force });
console.log(`Restore ${report.verified ? "VERIFIED" : "FAILED"}: ${filePath}`);
for (const [table, n] of Object.entries(report.restored)) {
  if (n > 0) console.log(`  ${table}: ${n}`);
}
if (!report.verified) {
  for (const m of report.mismatches) console.log(`  MISMATCH: ${m}`);
  process.exit(1);
}
