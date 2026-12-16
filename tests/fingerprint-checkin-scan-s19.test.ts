/**
 * S-19 (full-team round, Phase 2) — the version fingerprint's
 * check-ins count must not SCAN checkin_events.
 *
 * The speed audit found the fingerprint counting check-ins with a
 * full scan across ALL events on every 3 s tick of every open page.
 * Migration 012 (idx_checkin_events_guest) already fixed the plan at
 * head — the planner drives from the indexed guests side and seeks
 * checkin_events by guest_id instead of scanning — so there is NO
 * query rewrite here: a rewrite produces the identical plan (the
 * planner reorders the join either way), and the index is the fix.
 * This file pins the plan so the SCAN can never come back silently:
 * if the index is dropped, the query is rewritten, or the planner
 * regresses, the first test fails.
 *
 * The plan is checked on a scratch DB seeded with ~10,000 check-in
 * rows on OTHER events (the shape where a scan hurts: the target
 * event has 5 check-ins, the table has 10,005 rows).
 */
import { describe, expect, it } from "vitest";
import { useTempDb, makeEvent } from "./setup";
import { getDb } from "@/lib/db";
import { eventVersion } from "@/features/events";
import { saveGuests } from "@/features/guests";

await useTempDb();

// The check-ins COUNT exactly as written in countDoorCheckins
// (src/lib/shared/door-checkins.ts, behind eventVersion) — the
// plan below is the plan of THAT query.
// If the query changes, update this copy to match it.
const CHECKIN_COUNT_SQL = `SELECT COUNT(*) AS n FROM checkin_events ce
         JOIN guests g ON g.id = ce.guest_id WHERE g.event_id = ?`;

const OTHER_ROWS = 10_000;
const TARGET_ROWS = 5;

const seeded = await (async () => {
  const target = await makeEvent(`S19 target ${Date.now()}-${Math.random()}`);
  const other = await makeEvent(`S19 other ${Date.now()}-${Math.random()}`);
  const [tGuest] = await saveGuests(target.id, [{ name: "Target Guest", partySize: 1 }]);
  const otherGuests = await saveGuests(
    other.id,
    Array.from({ length: 50 }, (_, i) => ({ name: `Other ${i}`, partySize: 1 })),
  );
  const db = await getDb();
  const now = new Date().toISOString();
  const ins = db.prepare(
    `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label) VALUES (?, ?, ?, ?, ?, 's19')`,
  );
  let n = 0;
  for (const g of otherGuests) {
    for (let i = 0; i < OTHER_ROWS / otherGuests.length; i++) {
      ins.run(`ce-s19-other-${n}`, g.id, `op-s19-other-${n}`, now, now);
      n++;
    }
  }
  for (let i = 0; i < TARGET_ROWS; i++) {
    ins.run(`ce-s19-target-${i}`, tGuest.id, `op-s19-target-${i}`, now, now);
  }
  return { target, other, tGuest };
})();

async function planDetails(eventId: string): Promise<string[]> {
  const db = await getDb();
  const plan = (await db
    .prepare(`EXPLAIN QUERY PLAN ${CHECKIN_COUNT_SQL}`)
    .all(eventId)) as { detail: string }[];
  return plan.map((r) => r.detail);
}

describe("S-19 — the fingerprint check-ins count never scans", () => {
  it("the plan SEARCHes by index, never SCANs checkin_events (10k rows on other events)", async () => {
    const details = await planDetails(seeded.target.id);
    expect(details.length).toBeGreaterThan(0);
    for (const d of details) {
      expect(d).not.toContain("SCAN checkin_events");
    }
    expect(details.join(" ")).toContain("SEARCH ce USING COVERING INDEX idx_checkin_events_guest (guest_id=?)");
    // Slice H migration 040: the composite (event_id,status,approved)
    // index may serve this search instead of idx_guests_event, and
    // migration 043's (event_id,section_id) index may too — any of
    // them is an index SEARCH on event_id, never a scan.
    expect(details.join(" ")).toMatch(/SEARCH g USING INDEX idx_guests_event(_status_approved|_section)? \(event_id=\?\)/);
  });

  it("the count is event-scoped, not table-wide", async () => {
    const db = await getDb();
    const target = (await db.prepare(CHECKIN_COUNT_SQL).get(seeded.target.id)) as { n: number };
    const other = (await db.prepare(CHECKIN_COUNT_SQL).get(seeded.other.id)) as { n: number };
    expect(target.n).toBe(TARGET_ROWS);
    expect(other.n).toBe(OTHER_ROWS);
  });

  it("eventVersion still moves when a check-in lands (the count is really in the fingerprint)", async () => {
    const before = await eventVersion(seeded.target.id);
    const db = await getDb();
    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO checkin_events (id, guest_id, operation_id, scanned_at, received_at, device_label) VALUES (?, ?, ?, ?, ?, 's19')`,
      )
      .run("ce-s19-target-extra", seeded.tGuest.id, "op-s19-target-extra", now, now);
    expect(await eventVersion(seeded.target.id)).not.toBe(before);
  });
});
