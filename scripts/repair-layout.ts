/**
 * Repair v1 hall layouts on demand: `npm run db:repair`.
 *
 * Databases created by v1 carry the old broken hall coordinates (long
 * tables at x=5 / x=95, overlapping the round columns). The server
 * repairs them automatically on first open (see repairLegacyHallLayouts
 * in src/lib/db.ts), but this script lets you check and repair a
 * database file directly — it prints every event's layout status so you
 * can SEE that the fix landed, instead of trusting it blindly.
 *
 * Usage:  npm run db:repair
 *         DATABASE_PATH=/path/to/db.sqlite npm run db:repair
 *
 * Safe by design: only events matching the exact v1 signature are
 * changed, only their tables' x/y move, and seats/guests/bookings are
 * untouched (they are attached to table ids). Idempotent — run it as
 * often as you like.
 */
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { getDb, repairLegacyHallLayouts, rows } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/migrations";
import { DEMO_LAYOUT, isLegacyLayout } from "../src/features/seating";

const file = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(process.cwd(), "data", "seat-invitation.db");

// Look BEFORE the server layer opens the database: opening it runs the
// automatic repair, so this read-only peek is how we know what this run
// actually fixed.
// Minimal shape both the raw node:sqlite connection (the read-only
// peek) and the DbAdapter (getDb) satisfy: prepare + all. Typed
// structurally so this script works with either without a cast.
type Queryable = {
  prepare(sql: string): {
    all(...params: unknown[]): unknown[] | Promise<unknown[]>;
  };
};
type TableRow = { label: string; kind: string; x: number; y: number };
async function tablesOf(conn: Queryable, eventId: string): Promise<TableRow[]> {
  return rows<TableRow>(
    await conn
      .prepare("SELECT label, kind, x, y FROM tables WHERE event_id = ?")
      .all(eventId),
  );
}

// NOTE (v2.11): no top-level await in this file — esbuild/tsx rejects
// it with the CJS output format (the same break that failed CI's
// backup/restore smoke test on the v2.10 push). Everything awaits
// inside main().
async function main(): Promise<void> {
  const peek = new DatabaseSync(file, { readOnly: true });
  const events = rows<{ id: string; name: string }>(
    peek.prepare("SELECT id, name FROM events ORDER BY created_at").all(),
  );
  const legacyBefore: { id: string; name: string }[] = [];
  for (const e of events) {
    if (isLegacyLayout(await tablesOf(peek, e.id))) legacyBefore.push(e);
  }
  peek.close();

  if (events.length === 0) {
    console.log("No events in this database — nothing to repair.");
    process.exit(0);
  }

  // Opening the database (getDb) no longer migrates it (migrations
  // round, 2026-12-03): migrate first, so a pre-migration database
  // does not fail fast here. On a migrated database this is a no-op.
  await migrateDatabase();
  await getDb();
  await repairLegacyHallLayouts({ demoLayout: DEMO_LAYOUT, isLegacyLayout });

  const after = await getDb();
  for (const event of events) {
    const tables = await tablesOf(after, event.id);
    const matchesCurrent = DEMO_LAYOUT.every((spec) => {
      const t = tables.find((x) => x.label === spec.label);
      return t && t.x === spec.x && t.y === spec.y;
    });
    const wasLegacy = legacyBefore.some((e) => e.id === event.id);
    const status = matchesCurrent
      ? "fixed layout (matches the current hall)"
      : isLegacyLayout(tables)
        ? "LEGACY layout (v1 coordinates — still broken)"
        : "custom layout (left alone)";
    console.log(
      `- ${event.name} (${event.id}): ${status}${wasLegacy ? " — repaired by this run" : ""}`,
    );
  }
  if (legacyBefore.length > 0) {
    console.log(
      `\nRepaired ${legacyBefore.length} event(s) with the v1 layout. Guests keep their exact seats — only where the tables are drawn moved.`,
    );
  } else {
    console.log(
      "\nNothing to repair — every event is already on the fixed layout or a custom one.",
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
