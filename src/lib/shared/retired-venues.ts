// Shared (row 3, feature boundaries): the retired ids are
// imported by VALUE from a client component (SettingsForm), so
// they live in shared — never behind the seating barrel, which
// also carries server code (db) that would break the client build
// (1d lesson). The seating index re-exports them for server callers.
/**
 * Venue ids retired from the options (v2.23; cabaret-hall retired
 * 2026-12-13 by Shady — "شيل قاعة الكباريه والحاجات اللي ملهاش
 * لازمة": no persona door owns a cabaret world).
 *
 * This module is deliberately import-free: the ids are needed by
 * CLIENT components (SettingsForm filters both its venue-change
 * select and its theme list), and src/lib/venues.ts imports the
 * database — importing it from a client component would pull `pg`
 * into the browser bundle and break the build. venues.ts re-exports
 * this list, so server code keeps importing from "@/lib/venues".
 *
 * Rows with these ids stay in databases that already seeded them —
 * an existing event on one keeps working, and the Settings page
 * still lists the event's OWN venue — but no picker offers them,
 * and no fresh database seeds them.
 */
export const RETIRED_VENUE_IDS = ["summit-hall", "theatre-hall", "cabaret-hall"];
