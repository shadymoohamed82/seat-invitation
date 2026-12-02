/**
 * The hosted demo event (production only).
 *
 * The live demo is one event — Meridian Labs Annual Dinner, 120 seats,
 * empty hall — that every visitor sees. It has a FIXED id so its URL
 * never moves (`/events/demo-meridian-labs-annual-dinner`) and so the
 * daily reset always targets the same event.
 *
 * - `ensureDemoSeeded()` runs once per server start (see
 *   src/instrumentation.ts). It seeds ONLY when the events table is
 *   empty, so it can never wipe or duplicate a real event. Two cold
 *   starts racing each other are harmless: both insert the same fixed
 *   id, the loser gets a primary-key violation and finds the event
 *   already there.
 * - `resetDemoEvent()` restores the demo to pristine: guests,
 *   bookings, check-ins and keep-apart rules gone, every seat FREE.
 *   Called by POST/GET /api/demo/reset (daily Vercel Cron + the
 *   manual "Reset demo" button on the demo dashboard).
 *
 * Local dev is unchanged: `npm run db:setup` (scripts/seed.ts) still
 * seeds with a random id, as it always did.
 */
import { getDb, row, withTransaction } from "./db";
import { createEventWithHostSecret, getEvent } from "./events";
import { ensureVenues } from "./venues";
import type { Event } from "./types";

/** Fixed id of the hosted demo event — stable URL, stable reset target. */
export const DEMO_EVENT_ID = "demo-meridian-labs-annual-dinner";

/**
 * Seed the demo event when the database has no events at all.
 * Returns the event and its host secret ONCE (the caller must not log
 * or store the secret — the instrumentation caller discards it), or
 * null when there was nothing to seed.
 */
export function ensureDemoSeeded(): { event: Event; hostSecret: string } | null {
  const db = getDb();
  const count = row<{ n: number }>(
    db.prepare(`SELECT COUNT(*) AS n FROM events`).get(),
  );
  if ((count?.n ?? 0) > 0) return null;
  ensureVenues();
  try {
    const { event, hostSecret } = createEventWithHostSecret({
      id: DEMO_EVENT_ID,
      name: "Meridian Labs Annual Dinner",
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
      linkMode: "private",
      mealOptions: ["Meat", "Vegetarian"],
      mealOptionsAr: ["لحوم", "نباتي"],
    });
    return { event, hostSecret };
  } catch (err) {
    // Cold-start race: another instance seeded the same fixed id first.
    // If the demo event exists now, that instance won — nothing to do.
    if (getEvent(DEMO_EVENT_ID)) return null;
    throw err;
  }
}

/**
 * Restore ONLY the demo event to pristine. Returns false when there is
 * no demo event to reset (the caller answers 404). Bookings die with
 * their guests (ON DELETE CASCADE); check-ins have no cascade, so they
 * are deleted first. Keep-apart rules reference deleted guests, so
 * they go too — "pristine" means pristine.
 */
export function resetDemoEvent(): boolean {
  const event = getEvent(DEMO_EVENT_ID);
  if (!event) return false;
  withTransaction((tx) => {
    tx.prepare(
      `DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(DEMO_EVENT_ID);
    tx.prepare(`DELETE FROM guests WHERE event_id = ?`).run(DEMO_EVENT_ID);
    tx.prepare(`DELETE FROM keep_apart WHERE event_id = ?`).run(DEMO_EVENT_ID);
    tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL WHERE event_id = ?`,
    ).run(DEMO_EVENT_ID);
  });
  return true;
}
