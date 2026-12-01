/**
 * Seed — the demo event, exactly as approved:
 * Meridian Labs Annual Dinner, 120 seats (T-01…T-10: 8 round tables of 10
 * + 2 long tables of 20), 2 meals (Meat / Vegetarian), EMPTY hall — no
 * guests, no bookings, as if the event was just created. The host is the
 * first perspective: Shady creates the event, imports a guest list, and
 * watches the hall fill.
 *
 * Usage: npm run db:setup
 */
import { getDb, closeDb } from "../src/lib/db";
import { ensureVenues } from "../src/lib/venues";
import { createEvent, listEvents } from "../src/lib/events";

function main(): void {
  ensureVenues();
  const db = getDb();
  const existing = listEvents();
  if (existing.length > 0) {
    console.log(`Seed skipped: ${existing.length} event(s) already exist.`);
    closeDb();
    return;
  }
  const event = createEvent({
    name: "Meridian Labs Annual Dinner",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
    linkMode: "private",
    mealOptions: ["Meat", "Vegetarian"],
  });
  const seats = db
    .prepare(`SELECT COUNT(*) AS c FROM seats WHERE event_id = ?`)
    .get(event.id) as { c: number };
  console.log(`Seeded: "${event.name}" (${event.id})`);
  console.log(`  Venue: The Grand Hall · ${seats.c} seats · 0 guests · 0 bookings`);
  console.log("  Hall is empty — import a guest list to begin.");
  closeDb();
}

main();
