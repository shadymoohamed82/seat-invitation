/**
 * npm run db:seed-demo — seed the hosted demo event, explicitly.
 *
 * The deploy-time replacement for the old cold-start seed in
 * src/instrumentation.ts: migrates first (a fresh database has no
 * schema yet), then creates the fixed-id demo event
 * (Meridian Labs Annual Dinner, 120 seats, empty hall) when it is
 * missing. Re-running it is a no-op — it never touches any other
 * event, and it never re-creates a demo a visitor deleted in
 * explore mode (that self-healing is the demo reset route's job:
 * GET/POST /api/demo/reset re-seeds only the fixed demo id).
 *
 * Usage: npm run db:seed-demo
 *        DATABASE_URL=... npm run db:seed-demo   (seed the live demo)
 */
import { closeDb, getDb } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/migrations";
import { DEMO_EVENT_ID, ensureDemoSeeded } from "../src/lib/demo";

async function main(): Promise<void> {
  await migrateDatabase();
  const seeded = await ensureDemoSeeded();
  if (!seeded) {
    console.log(`Demo event already exists (${DEMO_EVENT_ID}) — nothing to do.`);
  } else {
    const db = await getDb();
    const seats = await db
      .prepare(`SELECT COUNT(*) AS c FROM seats WHERE event_id = ?`)
      .get(seeded.event.id) as { c: number };
    console.log(`Seeded demo: "${seeded.event.name}" (${seeded.event.id})`);
    console.log(`  Venue: The Grand Hall · ${seats.c} seats · 0 guests · 0 bookings`);
    // The host link, printed ONCE here — only its hash is stored.
    // Do not log or store the secret anywhere else.
    console.log(`  Host link: /events/${seeded.event.id}?host=${seeded.hostSecret}`);
  }
  await closeDb();
}

main();
