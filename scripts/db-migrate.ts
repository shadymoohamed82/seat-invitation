/**
 * npm run db:migrate — apply every pending migration, in order.
 *
 * Reads DATABASE_URL (Postgres / Neon) or DATABASE_PATH (local
 * SQLite file), exactly like the server. Each migration runs in one
 * transaction and is recorded in `schema_migrations` with its
 * SHA-256 checksum. Stops at the first failure and names the
 * version — fix that migration (or write a new one) and run again;
 * already-applied migrations are skipped.
 *
 * Run this as a deploy step (and in CI against a scratch database),
 * NEVER from a request handler. Exit code 0 = up to date, 1 = a
 * migration failed (message names the version).
 */
import { closeDb } from "../src/lib/db";
import { migrateDatabase, MigrationError } from "../src/lib/migrations";

async function main(): Promise<void> {
  let code = 0;
  try {
    const report = await migrateDatabase();
    const total =
      report.applied.length + report.skipped.length + report.alreadyApplied.length;
    if (report.applied.length > 0) {
      console.log(`Applied migration(s): ${report.applied.join(", ")}`);
    }
    if (report.skipped.length > 0) {
      console.log(
        `Recorded without DDL (schema already present): ${report.skipped.join(", ")}`,
      );
    }
    if (report.applied.length === 0 && report.skipped.length === 0) {
      console.log(`Database is up to date (${total} migration(s) applied).`);
    } else {
      console.log(`Database now at ${total} applied migration(s).`);
    }
  } catch (err) {
    if (err instanceof MigrationError) {
      console.error(`db:migrate FAILED at migration ${err.version}: ${err.message}`);
      console.error(
        "The database is unchanged for that migration (its transaction rolled back). Fix the migration and run again.",
      );
    } else {
      console.error(
        `db:migrate FAILED: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    code = 1;
  } finally {
    await closeDb();
  }
  process.exit(code);
}

main();
