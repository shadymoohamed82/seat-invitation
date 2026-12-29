/**
 * The hosted demo event (production only).
 *
 * The live demo is one event — Meridian Labs Annual Dinner, 120 seats,
 * with its 12 sample guests — that every visitor sees. It has a FIXED id so its URL
 * never moves (`/events/demo-meridian-labs-annual-dinner`) and so the
 * daily reset always targets the same event.
 *
 * - `ensureDemoSeeded()` is the narrow demo-id runtime guard: the
 *   demo reset route (GET/POST /api/demo/reset) and the explicit
 *   `npm run db:seed-demo` script call it. It seeds ONLY when the
 *   fixed demo id is missing — on a fresh database, or after a
 *   visitor deleted it in explore mode (v2.2) — so it can never wipe
 *   or duplicate a real event. Two cold starts racing each other are
 *   harmless: both insert the same fixed id, the loser gets a
 *   primary-key violation and finds the event already there. It is
 *   NO LONGER called from src/instrumentation.ts on server start
 *   (migrations round, 2026-12-03).
 * - `resetDemoEvent()` restores the demo to pristine: guests,
 *   bookings, check-ins, keep-apart rules and seat-hold requests
 *   gone, every seat FREE, then the 12 sample guests reseeded
 *   (Living Demo — the post-reset hall is filling, not empty),
 *   and the seeded event settings back — name, date, meals, theme,
 *   door mode, door PIN, numbers deadline, pick mode and the
 *   general-link open count.
 *   Called by POST/GET /api/demo/reset (daily Vercel Cron + the
 *   manual "Reset demo" button on the demo dashboard).
 *
 * Local dev is unchanged: `npm run db:setup` (scripts/seed.ts) still
 * seeds with a random id, as it always did.
 *
 * Feature boundaries row 5, slice 5E (D-5-10): the seeder half of
 * src/lib/demo.ts moves into the events feature behind the public
 * index; the live-verification scratch cleanup half is
 * demo-cleanup.ts beside it. Sibling wiring:
 * createEventWithHostSecret / getEvent are direct sibling imports
 * (check6 internal-module concept) and ensureVenues comes through
 * the retained @/lib/venues shim (R3);
 * DEMO_EVENT_ID is still DEFINED in host-auth (shared-auth) and
 * re-exported here so every existing import site keeps working
 * through the index. Server-only (1d lesson).
 */
import { getDb, withTransaction, type DbAdapter } from "@/lib/db";
import { createEventWithHostSecret } from "./creation";
import { getEvent } from "./event-read";
import { DEMO_EVENT_ID } from "@/lib/host-auth";
import { ensureVenues } from "@/lib/venues";
import type { Event } from "@/lib/types";
import { rollingAnnualDate } from "@/lib/shared/rolling-sample-date";

/** Re-exported so every existing import site keeps working. */
export { DEMO_EVENT_ID };

/**
 * The demo seeder — a function that writes the sample guests inside
 * a transaction the caller owns. It lives in the demo-samples
 * FEATURE (src/features/demo-samples), and shared code may not
 * import a feature (feature boundaries, CI gate) — so the seeder
 * arrives here as a callback from the app-level caller (the demo
 * reset route, the db:seed-demo script), which imports the feature
 * directly. The wipe + reseed below stays ONE transaction either
 * way; without a seeder the demo resets to empty, exactly as before.
 */
export type DemoSeeder = (tx: DbAdapter) => Promise<void>;

/**
 * Seed the demo event when it is missing. Returns the event and its
 * host secret ONCE (the caller must not log or store the secret — the
 * instrumentation caller discards it), or null when the demo already
 * exists.
 *
 * Living Demo (D-LD4): when the demo is created fresh, `seed`
 * writes the 12 sample guests too (in their own transaction right
 * after creation) — otherwise a fresh database shows an empty demo
 * until the next cron run. Without a seeder the event is created
 * empty, as before.
 *
 * Self-healing (v2.2): the demo is a fixture, not user data — in
 * explore mode any visitor can delete it, so the seed re-creates it
 * whenever it is missing, even when other events exist. It never
 * touches any other event: only the fixed demo id is ever inserted.
 */
/** The demo night's anchor; rollingAnnualDate keeps it ahead. */
const DEMO_DATE_ANCHOR = "2027-03-12T19:00:00";

export async function ensureDemoSeeded(
  seed?: DemoSeeder,
): Promise<{ event: Event; hostSecret: string } | null> {
  const db = await getDb();
  if (await getEvent(DEMO_EVENT_ID)) return null;
  await ensureVenues();
  // The race guard below must only swallow a creation failure: if
  // THIS call created the event and the seed then throws, the event
  // exists without samples — that error must reach the caller, not
  // read as "another instance won".
  let created = false;
  try {
    const { event, hostSecret } = await createEventWithHostSecret({
      id: DEMO_EVENT_ID,
      name: "Meridian Labs Annual Dinner",
      // D6: the demo night rolls by whole years so it is always
      // comfortably ahead, never a past date on the showcase.
      date: rollingAnnualDate(DEMO_DATE_ANCHOR, Date.now()),
      venueId: "grand-hall",
      // Market readiness (demo reseed): the demo runs as an OPEN
      // GENERAL link on purpose — it is the public try-it path, and
      // the reset comment below always said so while the seed
      // created it private. A delete + reseed used to silently close
      // the try-it link; now seed and reset agree.
      linkMode: "general",
      generalOpen: true,
      mealOptions: ["Meat dish", "Vegetarian dish"],
      mealOptionsAr: ["طبق لحم", "طبق نباتي"],
    });
    created = true;
    if (seed) {
      await withTransaction(async (tx) => {
        await seed(tx);
      });
    }
    // Demo seed always issues (named exception); null is impossible here.
    return { event, hostSecret: hostSecret as string };
  } catch (err) {
    // Cold-start race: another instance seeded the same fixed id first.
    // If the demo event exists now, that instance won — nothing to do.
    if (!created && (await getEvent(DEMO_EVENT_ID))) return null;
    throw err;
  }
}

/**
 * Restore ONLY the demo event to pristine. Returns false when there is
 * no demo event to reset (the caller answers 404). Bookings die with
 * their guests (ON DELETE CASCADE); check-ins have no cascade, so they
 * are deleted first. Keep-apart rules reference deleted guests, so
 * they go too — "pristine" means pristine.
 *
 * v2.28 (demo drift — Shady's dark-mode report): the reset used to
 * restore only guests/seats, so anything a visitor changed in
 * explore-mode Settings STUCK. The live demo had drifted exactly
 * that way: a dark-navy theme override (so the theme toggle changed
 * almost nothing "inside" — the venue's dark palette barely moves
 * in dark mode) and pre-v2.23 short meal names ("Meat" instead of
 * the seeded "Meat dish"). The reset now restores the seeded meal
 * options and clears the theme override, so the demo is a light
 * Grand Hall again and the toggle visibly changes the inside.
 * Market readiness: linkMode/generalOpen ARE restored now, to the
 * seeded general+open — the old "deliberately NOT restored" left
 * the try-it path dead whenever a visitor flipped the demo to a
 * private link, because no reset ever reopened it and the seed
 * itself created it private.
 *
 * DF-79 (full-team round, Phase 2 — demo reset restores almost
 * nothing): the same Settings drift applied to everything else a
 * visitor can flip in explore mode, and the reset left all of it —
 * doorMode, doorPin, numbersDeadline and generalLinkOpens (observed
 * live: generalLinkOpens stayed 6 across resets). The reset now
 * restores the full seeded settings set in the same UPDATE —
 * name, date, seat cap, invite text, custom questions, pick mode,
 * auto-approve-clean, deadline disposition, approval expectation,
 * door mode ('qr'), door PIN (NULL), numbers deadline (NULL) and
 * the general-link open count (0) — plus the pending seat-hold
 * requests, which listHoldRequests reads raw (no guest join), so a
 * stale request would surface in the host's approval queue and in
 * the requests fingerprint for guests who no longer exist.
 * R2-7 (D1 closed): venue change / seating toggle / layout edit
 * are disabled for the demo (UI reason + server guard), so the
 * layout can no longer drift; the reset also restores
 * venue_id='grand-hall' to heal any pre-guard drift. Tables/seats
 * layout itself is not re-seeded (it cannot change any more);
 * audit_log
 * (the reset itself writes a demo_reset row after it runs) and
 * guest_link_resends (never deleted by the app by design — and
 * invisible after a reset anyway, since listLinkResends JOINs
 * guests).
 *
 * The door mode is written by raw SQL here, not updateEventSettings,
 * on purpose: the mid-night lock in updateEventSettings would refuse
 * a mode change while check-ins exist — and the check-ins are deleted
 * first in this same transaction, so the lock cannot trip on a reset.
 *
 * Living Demo (D-LD4): `seed` writes the 12 sample guests at the
 * end of this SAME transaction — the wipe and the reseed are atomic,
 * so a reset can never leave an empty demo behind, and a failed
 * seed rolls the wipe back too. Without a seeder the demo resets to
 * empty, exactly as before (the manual "Reset demo" button and the
 * daily cron both pass the seeder through the reset route).
 */
export async function resetDemoEvent(seed?: DemoSeeder): Promise<boolean> {
  const event = await getEvent(DEMO_EVENT_ID);
  if (!event) return false;
  await withTransaction(async (tx) => {
    await tx.prepare(
      `DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id = ?)`,
    ).run(DEMO_EVENT_ID);
    // S-10 (migration 011): release the seats BEFORE deleting the
    // guests — the seats.booked_by / held_by composite FKs would
    // refuse the guest delete while a seat still references them
    // (same reorder as deleteEvent in events.ts).
    await tx.prepare(
      `UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL WHERE event_id = ?`,
    ).run(DEMO_EVENT_ID);
    await tx.prepare(`DELETE FROM guests WHERE event_id = ?`).run(DEMO_EVENT_ID);
    await tx.prepare(`DELETE FROM keep_apart WHERE event_id = ?`).run(DEMO_EVENT_ID);
    // DF-79: pending seat-hold requests reference the deleted
    // guests (no FK) and are read raw — delete them with the rest
    // of the guest state, or the approval queue shows ghosts.
    await tx.prepare(`DELETE FROM seat_hold_requests WHERE event_id = ?`).run(DEMO_EVENT_ID);
    // Lane D (REC-7): removed-guest tombstones carry a full
    // snapshot (visitor name/phone) and seating rules name guest
    // pairs — "pristine" must purge both, demo-scoped only, or
    // visitor PII outlives every reset forever.
    await tx.prepare(`DELETE FROM deleted_guests WHERE event_id = ?`).run(DEMO_EVENT_ID);
    await tx.prepare(`DELETE FROM seating_rules WHERE event_id = ?`).run(DEMO_EVENT_ID);
    // v2.28 + DF-79: restore the seeded settings (see header) —
    // the values ensureDemoSeeded() creates the demo with, plus the
    // column defaults for everything the seed leaves unset.
    // Market readiness: link_mode/general_open ARE restored now, to
    // the seeded general+open — the reset used to leave them alone,
    // so a visitor who flipped the demo to a private link closed
    // the public try-it path and no reset ever reopened it. The
    // door PIN is still NOT touched here (door_pin = NULL, DF-87
    // deferred to the very end by Shady — do not change it).
    await tx.prepare(
      `UPDATE events SET
         name = ?, date = ?, seat_cap = NULL,
         meal_options = ?, meal_options_ar = ?,
         invite_text = NULL, custom_questions = '[]',
         theme_override = NULL, numbers_deadline = NULL,
         door_pin = NULL, pick_mode = 'instant',
         auto_approve_clean = 0, deadline_disposition = 'decline',
         approval_expectation = NULL, door_mode = 'qr',
         venue_id = 'grand-hall',
         link_mode = 'general', general_open = 1,
         general_link_opens = 0
       WHERE id = ?`,
    ).run(
      "Meridian Labs Annual Dinner",
      rollingAnnualDate(DEMO_DATE_ANCHOR, Date.now()),
      JSON.stringify(["Meat dish", "Vegetarian dish"]),
      JSON.stringify(["طبق لحم", "طبق نباتي"]),
      DEMO_EVENT_ID,
    );
    // Living Demo: reseed the samples in this same transaction.
    if (seed) await seed(tx);
  });
  return true;
}
