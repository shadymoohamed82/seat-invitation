/**
 * npm run db:backup — dump the current database to a JSON file.
 * Usage: DATABASE_PATH=data/seat-invitation.db npm run db:backup -- backups/2026-12-03.json
 * (Defaults to ./backups/<date>.json when no path is given.)
 * Reads only; safe against a live database. The file DOES contain
 * raw guest credentials (guests.token / entry_code are plaintext at
 * rest — Transform5 security review) beside the hashed host/door
 * secrets: it is a database copy, store it like one.
 *
 * NOTE (v2.11): no top-level await in this file — esbuild/tsx rejects
 * it with the CJS output format, which broke CI's backup/restore
 * smoke test on the v2.10 push. Everything awaits inside main().
 */
import path from "node:path";
import fs from "node:fs";
import { dumpDatabase, writeBackup } from "../src/lib/backup";

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const out =
    process.argv[2] && process.argv[2] !== "--force"
      ? process.argv[2]
      : path.join(
          process.cwd(), "backups",
          // Timestamped (slice C): the old date-only default made a
          // second backup on the same day silently overwrite the
          // first — exactly the copy an operator may need most.
          `${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
        );
  if (fs.existsSync(out) && !force) {
    console.error(`Refusing to overwrite existing backup: ${out} (pass --force to replace it)`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const file = await dumpDatabase();
  writeBackup(file, out);
  const total = Object.values(file.counts).reduce((a, b) => a + b, 0);
  console.log(`Backup written: ${out}`);
  console.log(`Tables: ${Object.keys(file.counts).length}, rows: ${total}, checksum: ${file.checksum.slice(0, 16)}…`);
  for (const [table, n] of Object.entries(file.counts)) {
    if (n > 0) console.log(`  ${table}: ${n}`);
  }
}

main().catch((err) => {
  // Message only: a driver error object can carry connection
  // details in its properties; logs must never hold them.
  console.error(err instanceof Error ? err.message : "failed");
  process.exit(1);
});
