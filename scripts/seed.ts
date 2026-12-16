/**
 * Seed — the demo event, exactly as approved:
 * Meridian Labs Annual Dinner, 120 seats (T-01…T-10: 8 round tables of 10
 * + 2 long tables of 20), 2 meals (Meat dish / Vegetarian dish), EMPTY hall — no
 * guests, no bookings, as if the event was just created. The host is the
 * first perspective: Shady creates the event, imports a guest list, and
 * watches the hall fill.
 *
 * Usage: npm run db:setup
 */
import { getDb, closeDb } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/migrations";
import { ensureVenues } from "@/features/seating";
import { createEventWithHostSecret } from "../src/features/events";

async function main(): Promise<void> {
  // A fresh local database has no schema yet — migrate first.
  await migrateDatabase();
  await ensureVenues();
  const db = await getDb();
  // ATLAS W2-04: count only — no event rows leave the database,
  // and the unscoped listing this used to call no longer exists.
  const existing = (await db
    .prepare(`SELECT COUNT(*) AS c FROM events`)
    .get()) as { c: number };
  if (Number(existing.c) > 0) {
    console.log(`Seed skipped: ${existing.c} event(s) already exist.`);
    await closeDb();
    return;
  }
  const { event, hostSecret } = await createEventWithHostSecret({
    name: "Meridian Labs Annual Dinner",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
    linkMode: "private",
    // v2.28: the dish names, not the pre-v2.23 ingredient names —
    // the product default since F9 (v2.23/v2.24), and what the
    // verify:screens guest walk picks ("Meat dish"). The old names
    // made the walk fail at the meal step: the confirm screen showed
    // "Meat" / "Vegetarian" and no "meat dish" button existed.
    mealOptions: ["Meat dish", "Vegetarian dish"],
    mealOptionsAr: ["طبق لحم", "طبق نباتي"],
  });
  const seats = await db
    .prepare(`SELECT COUNT(*) AS c FROM seats WHERE event_id = ?`)
    .get(event.id) as { c: number };
  console.log(`Seeded: "${event.name}" (${event.id})`);
  console.log(`  Venue: The Grand Hall · ${seats.c} seats · 0 guests · 0 bookings`);
  console.log("  Hall is empty — import a guest list to begin.");
  // The host link (v1.2 — P0-3): the dashboard opens only through it.
  // The raw secret is printed ONCE here — only its hash is stored.
  // Open it after `npm run dev` / `npm run start` (add the host origin):
  console.log(`  Host link: /events/${event.id}?host=${hostSecret}`);
  await closeDb();
}

main();
