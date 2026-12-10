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
 */
import { getDb, row, rows, withTransaction, type DbAdapter } from "./db";
import { createEventWithHostSecret, deleteEvent, getEvent } from "./events";
import { DEMO_EVENT_ID } from "./host-auth";
import { ensureVenues } from "./venues";
import type { Event } from "./types";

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
      date: "2027-03-12T19:00:00",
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
    return { event, hostSecret };
  } catch (err) {
    // Cold-start race: another instance seeded the same fixed id first.
    // If the demo event exists now, that instance won — nothing to do.
    if (!created && (await getEvent(DEMO_EVENT_ID))) return null;
    throw err;
  }
}

/**
 * One-time cleanup (v2.2): delete the scratch events left on the live
 * database by live-verification runs, whose host secrets were never
 * saved, so the delete API cannot remove them. Each rule is an exact
 * name AND a creation cutoff — a future event that happens to share a
 * name is never touched. After the first run there is nothing left to
 * delete, so it is naturally one-time — safe to run on every cold
 * start. Never touches the demo. Returns how many events were deleted.
 *
 * MIGRATIONS ROUND (2026-12-03): the canonical home of these rules
 * is now migrations/003-scratch-cleanup.sql, which runs them once
 * and records them as applied. These functions stay exported for the
 * existing tests that call them directly; nothing at startup calls
 * them anymore. Do not add new rules here — new orphans get a NEW
 * numbered migration.
 */
export const LIVE_VERIFICATION_CUTOFF = "2026-12-03T00:00:00.000Z";

/**
 * v2.5.1 — the cutoff GAP that let two orphans survive: the v2.5
 * finisher moved the cutoffs to 18:15Z, but Shady's own test events
 * "QA zz dup" and "Dinner" were created 19:22Z and 19:26Z — AFTER
 * the cutoff — so no cutoff-based rule could ever catch them, and
 * their host keys were lost, so the delete API could not remove
 * them either. A name + cutoff rule only works when the cutoff is
 * set AFTER the orphan exists, and every later round has to guess
 * it right. The fix is an exact-ID rule: an id can never collide
 * with a real event, so it needs no cutoff and never expires. New
 * orphans should be added by id, not by name + a guessed cutoff.
 */
export const SCRATCH_CLEANUP_IDS: Array<{ id: string; why: string }> = [
  // Shady's own test event, created 2026-12-02 19:22:42Z, 0 guests;
  // host key lost. Deleted by id — no name rule could catch it
  // (created after every cutoff in this file).
  { id: "6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d", why: "QA zz dup (Shady test, host key lost)" },
  // Shady's own test event, created 2026-12-02 19:26:40Z, 1 guest;
  // host key lost. Already gone from the live list at v2.5.1 start
  // (Shady deleted it himself, or a still-running process did) —
  // the rule stays as a guard and is a no-op while it is absent.
  { id: "dbcadcac-946b-4362-98be-79428407e118", why: "Dinner (Shady test, host key lost)" },
  // v2.6 live verification, 2026-12-02 ~21:5x EET: four hall-type test
  // events created by the verify script, whose host secrets were lost
  // (the script read body.id from a wrapped response and saved
  // nothing). Deleted by id on the next cold start — never by name.
  { id: "e2fffb2a-511c-4ca0-9402-672db918cedd", why: "V26 Gala Test (v2.6 live verify, host secret lost)" },
  { id: "12a33f39-556b-41eb-9361-b7dbce2c9d7e", why: "V26 Cabaret Test (v2.6 live verify, host secret lost)" },
  { id: "7495d564-f8b2-4207-b04c-144a85c49b03", why: "V26 Theatre Test (v2.6 live verify, host secret lost)" },
  { id: "819b17ee-388b-4f9f-8998-56d10c045b8d", why: "V26 Garden Test (v2.6 live verify, host secret lost)" },
  // v2.6 live verification, second run, 2026-12-02 ~22:08 EET: the
  // verify script saved host secrets to /tmp/v26-live.json and the
  // file was deleted before cleanup ran. Same pattern as above.
  { id: "bbaaf32d-28d0-4fa4-a115-92bee5c95698", why: "V26 Gala Test, 2nd run (v2.6 live verify, host secret lost)" },
  { id: "ad07f339-e46f-4255-a611-d567f971f39b", why: "V26 Cabaret Test, 2nd run (v2.6 live verify, host secret lost)" },
  { id: "b7f4fc1a-630e-4ba8-8962-09a75b48bcc8", why: "V26 Theatre Test, 2nd run (v2.6 live verify, host secret lost)" },
  { id: "151ef5e6-a558-43c9-8798-db5ecc22fca4", why: "V26 Garden Test, 2nd run (v2.6 live verify, host secret lost)" },
];

export const SCRATCH_CLEANUP_RULES: Array<{ name: string; createdBefore: string }> = [
  // v2.1 live-verification run (two events; one was booked).
  { name: "Live Verification Dinner", createdBefore: LIVE_VERIFICATION_CUTOFF },
  // v2.2.1 redeploy verification run: the agent's first delete-test
  // script crashed after creating the event, losing its host secret.
  { name: "Delete Test Dinner", createdBefore: LIVE_VERIFICATION_CUTOFF },
  // v2.4 live-verification run: a curl probe created "V24 Live Proof"
  // and the truncated output lost its host secret, so the delete API
  // cannot remove it. Tight cutoff (orphan created 2026-12-02
  // 14:17:48Z) — the verification driver's own fresh event shares the
  // name but is created after the cutoff, so it is never touched.
  { name: "V24 Live Proof", createdBefore: "2026-12-02T14:20:00.000Z" },
  // v2.4.3: the v2.4 live-verification driver's FIRST run crashed
  // (a log() call missing its `ok` argument) after creating "V24
  // Live Proof Run 2" and importing its 4 guests, before its delete
  // step — and the rerun wrapper's `rm -f /tmp/live-event.json`
  // deleted the saved host secret, so the delete API cannot remove
  // it. Orphan id 0866d081-4aee-409e-ab33-966448649553, created
  // 2026-12-02 14:50:32.149Z. Tight cutoff — the rerun's own event
  // (b582886a, deleted by the driver itself) shares the name but is
  // already gone, and no later event may carry this test name.
  { name: "V24 Live Proof Run 2", createdBefore: "2026-12-02T14:55:00.000Z" },
  // v2.5 live-verification run: every verification event is named
  // "V25 Live Proof" on purpose, so one rule covers all of them if
  // the driver's delete step is ever skipped or crashes.
  //
  // v2.5 FINISHER CORRECTION (2026-12-02, ~18:20Z): the cutoff below
  // was 17:36Z and it NEVER FIRED — the orphans it was written for
  // were actually created LATER than the comment assumed. The live
  // list at finisher start showed twelve orphans, all created
  // 17:57:10Z–18:08:00Z: five "V25 Live Proof" (4–5 guests each),
  // five 120-char "A" names, and TWO "V25 UI Create" (the UI
  // driver's create-flow runs — a name no rule covered at all).
  // The cutoff is now 2026-12-02T18:15:00.000Z (latest orphan
  // 18:08:00.902Z). The finisher's own verification events are named
  // "V25 Finisher Proof" / "V25 Finisher Big Hall", are created
  // after 18:15Z, and are deleted by the probe itself — no rule
  // covers them, and a later cold start must never delete an event
  // the finisher is still verifying.
  { name: "V25 Live Proof", createdBefore: "2026-12-02T18:15:00.000Z" },
  // The same crashed runs left the 120-char spaceless-name events
  // ("A"×120, the A11 overflow proof) orphaned with their host
  // secrets — a different name, so they need their own exact-name
  // rule with the same cutoff.
  { name: "A".repeat(120), createdBefore: "2026-12-02T18:15:00.000Z" },
  // The UI driver's create-flow runs ("V25 UI Create", created
  // 18:00:55Z and 18:08:00Z) — same crashed run, same lost secrets,
  // uncovered name until this rule.
  { name: "V25 UI Create", createdBefore: "2026-12-02T18:15:00.000Z" },
];

export async function cleanupLiveVerificationEvents(): Promise<number> {
  const db = await getDb();
  let removed = 0;
  // Exact-id rules first: ageless, collision-proof (v2.5.1).
  for (const rule of SCRATCH_CLEANUP_IDS) {
    if (await getEvent(rule.id)) {
      await deleteEvent(rule.id);
      removed++;
    }
  }
  for (const rule of SCRATCH_CLEANUP_RULES) {
    const found = rows<{ id: string }>(
      await db
        .prepare(
          `SELECT id FROM events WHERE name = ? AND created_at < ?`,
        )
        .all(rule.name, rule.createdBefore),
    );
    for (const { id } of found) {
      await deleteEvent(id);
      removed++;
    }
  }
  return removed;
}

/**
 * One-time cleanup (v2.3.1): delete the custom venue rows left on the
 * live database by the v2.3 live-verification run ("Arabic Hall",
 * "English Hall", "Photo Hall"). Their verification events were
 * deleted afterwards, but deleteEvent keeps the venue row by design
 * — it is a reusable "Saved hall" — so the rows leaked into the
 * new-event picker.
 *
 * NOTE (found during this round's live verification, not in the
 * original brief): the brief named two venues, but the v2.3 run
 * created THREE — one per verification event (AR description →
 * Arabic Hall, EN description → English Hall, photo → Photo Hall).
 * "English Hall" was still showing after the first v2.3.1 deploy
 * removed the other two, so it belongs on this list: same run, same
 * leak, same guards. A same-named venue an event references is
 * still untouched — the NOT IN guard does not care about the name.
 *
 * Guards (all three, in the ONE delete — atomic, so a race with a
 * host creating an event on the same venue cannot slip through):
 * - exact name ("Arabic Hall" / "Photo Hall");
 * - is_custom = 1 — never touches the four built-in venues;
 * - id NOT IN (SELECT venue_id FROM events) — never deletes a
 *   venue any event references. On Postgres, events.venue_id
 *   REFERENCES venues(id) with NO cascade, so deleting a referenced
 *   venue would fail anyway; on SQLite FKs are not enforced (the
 *   v2.2.1 lesson), so the guard must be in the SQL, not assumed
 *   from the database. Written as NOT IN (not NOT EXISTS) because
 *   pg-mem 3.0.14 cannot resolve the outer-table reference in a
 *   DELETE's correlated subquery — a documented pg-mem gap, same
 *   family as the alias.* gap in tests/postgres.test.ts; real
 *   Postgres accepts both forms. NOT IN is fail-closed here:
 *   events.venue_id is NOT NULL, so the set can never contain a
 *   NULL (the one case where NOT IN would delete nothing).
 *
 * NO creation-cutoff guard exists here, unlike the event cleanup
 * above: the venues table has NO created_at column. The exact name +
 * is_custom + unreferenced guards are the whole protection — a
 * same-named custom venue that an event references is untouched,
 * and after the first run there is nothing left to delete, so it is
 * naturally one-time. Safe to run on every cold start. Never touches
 * the demo event or its venue (grand-hall is built-in). Returns how
 * many venue rows were deleted.
 *
 * The v2.3 photo lives IN the venue row (a data URL, see
 * photo-storage.ts), so deleting the row deletes the photo too —
 * nothing is orphaned.
 */
export const SCRATCH_VENUE_NAMES: string[] = [
  "Arabic Hall",
  "English Hall",
  "Photo Hall",
];

export async function cleanupLiveVerificationVenues(): Promise<number> {
  const db = await getDb();
  let removed = 0;
  for (const name of SCRATCH_VENUE_NAMES) {
    const { changes } = await db
      .prepare(
        `DELETE FROM venues WHERE name = ? AND is_custom = 1
         AND id NOT IN (SELECT venue_id FROM events)`,
      )
      .run(name);
    removed += changes;
  }
  return removed;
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
 * Deliberately still NOT restored: venue_id / tables / seats
 * layout — restoring the venue alone would strand tables built
 * from another hall's layout, and a full layout re-seed is a bigger
 * change than this reset owns (named gap, not done here); audit_log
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
         link_mode = 'general', general_open = 1,
         general_link_opens = 0
       WHERE id = ?`,
    ).run(
      "Meridian Labs Annual Dinner",
      "2027-03-12T19:00:00",
      JSON.stringify(["Meat dish", "Vegetarian dish"]),
      JSON.stringify(["طبق لحم", "طبق نباتي"]),
      DEMO_EVENT_ID,
    );
    // Living Demo: reseed the samples in this same transaction.
    if (seed) await seed(tx);
  });
  return true;
}
