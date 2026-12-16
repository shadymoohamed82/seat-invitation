/**
 * Live-verification scratch cleanup (feature boundaries row 5,
 * slice 5E; D-5-10) — the cleanup half of src/lib/demo.ts, split
 * from the demo seeder (demo.ts beside this file) into the events
 * feature, behind the public index. Behaviour unchanged: exact
 * name/id + cutoff rules only, never the demo; the canonical home
 * of these rules is migrations/003-scratch-cleanup.sql and these
 * functions stay exported for the tests that call them directly
 * (see the block comments below). Do not add new rules here.
 *
 * Sibling wiring: getEvent / deleteEvent are direct sibling
 * imports (check6 internal-module concept). Server-only
 * (1d lesson).
 */
import { getDb, rows } from "@/lib/db";
import { deleteEvent } from "./delete";
import { getEvent } from "./event-read";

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

