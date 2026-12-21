/**
 * Door race proofs on REAL Postgres — market gaps 5.8/6.5.
 *
 * The door locks (market-ops slice C: guest-row FOR UPDATE in
 * check-in, event-row FOR UPDATE in walk-in record + general-link
 * registration, guest-row FOR UPDATE in admit/decline) were proven
 * only on SQLite (BEGIN IMMEDIATE serialises writers, so the race
 * cannot occur) and pinned by source assertions
 * (tests/market-ops-reliability.test.ts). pg-mem does not enforce
 * FOR UPDATE either. This script is the missing proof: the same
 * scenarios against an ISOLATED local/CI Postgres — never
 * production, never Neon.
 *
 * Usage (one scenario, or `all`):
 *   DATABASE_URL=postgres://postgres:postgres@localhost:5432/pgrace \
 *     npx tsx scripts/pg-race-door.ts checkin
 *   npm run test:pg-race-door        (same, `all`)
 *   npm run test:pg-race             (booking + door; CI runs this
 *                                     against its Postgres service —
 *                                     see .github/workflows/ci.yml)
 *
 * SAFETY GATE (scripts/pg-race-gate.ts): without DATABASE_URL the
 * script SKIPS loudly and exits 0 — never a fake pass on the SQLite
 * fallback. With PG_RACE_REQUIRED=1 (CI sets it) an unset
 * DATABASE_URL is a hard failure, so a missing Postgres service can
 * never look green. A remote DATABASE_URL is always refused: race
 * fixtures never write to a real database.
 *
 * Races run IN-PROCESS (Promise.all over direct calls, sharing the
 * pool — the way parallel HTTP requests arrive on different pool
 * clients; the production pool is max:2 per instance, so each round
 * has two truly concurrent transactions and the rest queue behind
 * the lock, exactly like extra door devices). Separate OS processes
 * add spawn jitter that dwarfs the race window and hides the race
 * (the pg-race-booking.ts S-1 lesson); rounds compensate.
 *
 * Scenarios (required outcomes stated in code):
 * - checkin: 8 parallel scans of ONE guest (distinct operation ids,
 *   distinct scannedAt). Every scan answers ok, exactly 1 is the
 *   first entry, every answer carries the SAME enteredAt, and that
 *   time is the one stored on the guest row (entry time stable,
 *   never overwritten by a later scan). Plus: 6 parallel replays of
 *   the SAME operation id — all ok, one enteredAt, exactly 1
 *   checkin_events row for that id (no UNIQUE-violation 500).
 * - walkin-capacity: door-admits policy, exactly 2 free seats, 6
 *   parallel walk-ins. Exactly 2 admitted, 4 pending (capacity),
 *   and the database agrees: 2 ARRIVED walk-ins, never an overfill.
 * - admit-decline: pending walk-in, host admit races host decline,
 *   20 rounds. Exactly one decision is the changer (the other is a
 *   replay), the final state agrees with itself (ARRIVED +
 *   checked_in_at + exactly 1 admit checkin_event, or DECLINED +
 *   no entry time + no admit event), and a later opposite decision
 *   cannot flip the settled state.
 * - general-cap: shared link, seatCap 10, 12 parallel households of
 *   partySize 2. Exactly 5 register, 7 are refused as full, and the
 *   stored party-size sum is exactly 10 — the cap counts seats and
 *   parallel registrations never cross it.
 */
import { getDb, closeDb, row } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/migrations";
import { newOperationId } from "../src/lib/tokens";
import { createEvent, updateEventSettings } from "@/features/events";
import { ensureVenues } from "@/features/seating";
import { registerGeneralGuest, saveGuests } from "@/features/guests";
import { checkIn } from "@/features/checkin";
import { admitWalkIn, declineWalkIn, recordWalkIn } from "@/features/door-rush";
import { enforcePgRaceGate } from "./pg-race-gate";

// Scratch-only test process (CI #452): seeding mints guest
// credentials, and derivation gives no dev pepper when NODE_ENV is
// unset (operator-shell protection, F2) — declare test when unset,
// exactly as vitest does. Explicit production is respected and
// still fails closed without a real pepper.
(process.env as Record<string, string | undefined>)["NODE_ENV"] ??= "test";

const AT = "2027-03-12T19:02:00.000Z";
const CHECKIN_ROUNDS = 10;
const CHECKIN_SCANS = 8;
const REPLAY_SCANS = 6;
const WALKIN_ROUNDS = 5;
const ADMIT_DECLINE_ROUNDS = 20;
const GENERAL_ROUNDS = 5;

async function count(sql: string, ...params: unknown[]): Promise<number> {
  const db = await getDb();
  const r = row<{ n: number }>(await db.prepare(sql).get(...params));
  return Number(r?.n ?? -1);
}

async function scenarioCheckin(): Promise<boolean> {
  await migrateDatabase();
  const event = await createEvent({
    name: "PG Door Checkin Race",
    date: "2027-03-12T19:00:00",
    venueId: null,
    linkMode: "private",
    generalOpen: false,
  });
  let bad = 0;
  for (let round = 0; round < CHECKIN_ROUNDS; round++) {
    const [guest] = await saveGuests(event.id, [
      { name: `Rush Guest ${round}`, partySize: 1 },
    ]);
    const results = await Promise.all(
      Array.from({ length: CHECKIN_SCANS }, (_, i) =>
        checkIn({
          operationId: newOperationId(),
          code: guest.entryCode!,
          scannedAt: `2027-03-12T19:0${i}:00.000Z`,
          eventId: event.id,
        }),
      ),
    );
    const firsts = results.filter((r) => r.ok && !r.alreadyEntered).length;
    const entered = new Set(results.map((r) => (r.ok ? r.enteredAt : "ERR")));
    const stored = row<{ checked_in_at: string | null; status: string }>(
      await (await getDb())
        .prepare(`SELECT checked_in_at, status FROM guests WHERE id = ?`)
        .get(guest.id),
    );
    const events = await count(
      `SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ?`,
      guest.id,
    );
    const ok =
      results.every((r) => r.ok) &&
      firsts === 1 &&
      entered.size === 1 &&
      stored?.status === "ARRIVED" &&
      [...entered][0] === stored?.checked_in_at &&
      events === CHECKIN_SCANS;
    if (!ok) {
      bad++;
      console.log(
        `[checkin] round ${round} FAIL — firsts=${firsts} entered=${[...entered].join(",")} stored=${JSON.stringify(stored)} events=${events}`,
      );
    }
  }
  // Same operation id replayed in parallel (offline outbox retry
  // racing itself): one row, one entry time, no throw.
  const [replayGuest] = await saveGuests(event.id, [
    { name: "Replay Guest", partySize: 1 },
  ]);
  const operationId = newOperationId();
  const replays = await Promise.all(
    Array.from({ length: REPLAY_SCANS }, () =>
      checkIn({
        operationId,
        code: replayGuest.entryCode!,
        scannedAt: AT,
        eventId: event.id,
      }),
    ),
  );
  const replayRows = await count(
    `SELECT COUNT(*) AS n FROM checkin_events WHERE operation_id = ?`,
    operationId,
  );
  const replayOk =
    replays.every((r) => r.ok) &&
    new Set(replays.map((r) => (r.ok ? r.enteredAt : "ERR"))).size === 1 &&
    replayRows === 1;
  if (!replayOk) {
    bad++;
    console.log(
      `[checkin] replay FAIL — rows=${replayRows} results=${JSON.stringify(replays)}`,
    );
  }
  console.log(
    `[checkin] Rounds: ${CHECKIN_ROUNDS} x ${CHECKIN_SCANS} scans + ${REPLAY_SCANS} same-id replays, inconsistent: ${bad}`,
  );
  console.log(
    bad === 0
      ? "[checkin] PASS — exactly one first entry per guest, entry time stable, replay is one row."
      : "[checkin] FAIL — double first entry, overwritten entry time, or replay threw/duplicated.",
  );
  return bad === 0;
}

async function scenarioWalkinCapacity(): Promise<boolean> {
  await migrateDatabase();
  await ensureVenues();
  let bad = 0;
  for (let round = 0; round < WALKIN_ROUNDS; round++) {
    const event = await createEvent({
      name: `PG Walkin Capacity ${round}`,
      date: "2027-03-12T19:00:00",
      venueId: "grand-hall",
    });
    await updateEventSettings(event.id, { walkinPolicy: "door-admits" });
    // Leave exactly 2 free seats (fixture: the store reads FREE
    // seats minus admitted walk-in party seats).
    const db = await getDb();
    const seats = (await db
      .prepare(`SELECT id FROM seats WHERE event_id = ? ORDER BY id`)
      .all(event.id)) as { id: string }[];
    for (const s of seats.slice(2)) {
      await db.prepare(`UPDATE seats SET status = 'BOOKED' WHERE id = ?`).run(s.id);
    }
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        recordWalkIn(event.id, {
          name: `Walker ${round}-${i}`,
          partySize: 1,
          operationId: newOperationId(),
          scannedAt: AT,
        }),
      ),
    );
    const admitted = results.filter((r) => r.outcome === "admitted").length;
    const pending = results.filter(
      (r) => r.outcome === "pending" && r.reason === "capacity",
    ).length;
    const arrivedRows = await count(
      `SELECT COUNT(*) AS n FROM guests
       WHERE event_id = ? AND is_walkin = 1 AND status = 'ARRIVED'`,
      event.id,
    );
    const ok = admitted === 2 && pending === 4 && arrivedRows === 2;
    if (!ok) {
      bad++;
      console.log(
        `[walkin-capacity] round ${round} FAIL — admitted=${admitted} pendingCapacity=${pending} arrivedRows=${arrivedRows}`,
      );
    }
  }
  console.log(`[walkin-capacity] Rounds: ${WALKIN_ROUNDS}, inconsistent: ${bad}`);
  console.log(
    bad === 0
      ? "[walkin-capacity] PASS — door-admits never admits past the free seats."
      : "[walkin-capacity] FAIL — hall overfilled or walk-ins lost.",
  );
  return bad === 0;
}

async function scenarioAdmitDecline(): Promise<boolean> {
  await migrateDatabase();
  const event = await createEvent({
    name: "PG Admit Decline Race",
    date: "2027-03-12T19:00:00",
    venueId: null,
    linkMode: "private",
    generalOpen: false,
  });
  let bad = 0;
  for (let round = 0; round < ADMIT_DECLINE_ROUNDS; round++) {
    const w = await recordWalkIn(event.id, {
      name: `Decided ${round}`,
      partySize: 2,
      operationId: newOperationId(),
      scannedAt: AT,
    });
    if (w.outcome !== "pending") {
      bad++;
      console.log(`[admit-decline] round ${round} FAIL — setup outcome=${w.outcome}`);
      continue;
    }
    const [admit, decline] = await Promise.all([
      admitWalkIn(event.id, w.guestId),
      declineWalkIn(event.id, w.guestId),
    ]);
    const stored = row<{ status: string; checked_in_at: string | null }>(
      await (await getDb())
        .prepare(`SELECT status, checked_in_at FROM guests WHERE id = ?`)
        .get(w.guestId),
    );
    const admitEvents = await count(
      `SELECT COUNT(*) AS n FROM checkin_events WHERE guest_id = ? AND operation_id = ?`,
      w.guestId,
      `walkin-admit-${w.guestId}`,
    );
    // Exactly one decision changed state; the other replayed it.
    const changers = [admit, decline].filter((r) => !r.replayed).length;
    const coherent =
      stored?.status === "ARRIVED"
        ? stored.checked_in_at !== null && admitEvents === 1 && admit.outcome === "admitted"
        : stored?.status === "DECLINED" &&
          stored.checked_in_at === null &&
          admitEvents === 0 &&
          admit.outcome === "closed";
    // A later opposite decision cannot flip the settled state.
    if (stored?.status === "ARRIVED") await declineWalkIn(event.id, w.guestId);
    else await admitWalkIn(event.id, w.guestId);
    const after = row<{ status: string }>(
      await (await getDb())
        .prepare(`SELECT status FROM guests WHERE id = ?`)
        .get(w.guestId),
    );
    const ok = changers === 1 && coherent && after?.status === stored?.status;
    if (!ok) {
      bad++;
      console.log(
        `[admit-decline] round ${round} FAIL — changers=${changers} admit=${JSON.stringify(admit)} decline=${JSON.stringify(decline)} stored=${JSON.stringify(stored)} admitEvents=${admitEvents} after=${after?.status}`,
      );
    }
  }
  console.log(`[admit-decline] Rounds: ${ADMIT_DECLINE_ROUNDS}, inconsistent: ${bad}`);
  console.log(
    bad === 0
      ? "[admit-decline] PASS — first decision wins, settled state never flips."
      : "[admit-decline] FAIL — arrived un-arrived, decline resurrected, or record disagrees.",
  );
  return bad === 0;
}

async function scenarioGeneralCap(): Promise<boolean> {
  await migrateDatabase();
  let bad = 0;
  for (let round = 0; round < GENERAL_ROUNDS; round++) {
    const event = await createEvent({
      name: `PG General Cap ${round}`,
      date: "2027-03-12T19:00:00",
      venueId: null,
      linkMode: "general",
      generalOpen: true,
      seatCap: 10,
    });
    const settled = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) =>
        registerWithTransientRetry(event.id, `Household ${round}-${i}`),
      ),
    );
    const fulfilled = settled.filter((s) => s.status === "fulfilled").length;
    const refusedFull = settled.filter(
      (s) =>
        s.status === "rejected" &&
        s.reason instanceof Error &&
        /full/i.test(s.reason.message),
    ).length;
    const used = await count(
      `SELECT COALESCE(SUM(party_size), 0) AS n FROM guests
       WHERE event_id = ? AND status != 'DECLINED'`,
      event.id,
    );
    const ok = fulfilled === 5 && refusedFull === 7 && used === 10;
    if (!ok) {
      bad++;
      const reasons = settled
        .filter((x) => x.status === "rejected")
        .map((x) => (x.status === "rejected" && x.reason instanceof Error ? x.reason.message : "?"));
      console.log(
        `[general-cap] round ${round} FAIL — fulfilled=${fulfilled} refusedFull=${refusedFull} usedSeats=${used} reasons=${reasons.join(" | ")}`,
      );
    }
  }
  console.log(`[general-cap] Rounds: ${GENERAL_ROUNDS}, inconsistent: ${bad}`);
  console.log(
    bad === 0
      ? "[general-cap] PASS — parallel households never cross the seat cap."
      : "[general-cap] FAIL — cap crossed or registrations lost.",
  );
  return bad === 0;
}

/**
 * One household registration, retrying ONLY transient connection
 * failures (pool connect timeout / socket drop under CPU pressure —
 * the pg-race-booking lookupGuest precedent). A "full" refusal is
 * the outcome under test and is never retried; the cap assertion
 * stays exact either way.
 */
async function registerWithTransientRetry(eventId: string, name: string) {
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      return await registerGeneralGuest(eventId, name, {
        partySize: 2,
        attending: true,
      });
    } catch (err) {
      last = err;
      const msg = err instanceof Error ? err.message : "";
      if (!/timeout|ECONN|connection|terminat|socket|EOF/i.test(msg)) throw err;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw last instanceof Error ? last : new Error("registration failed");
}

const SCENARIOS: Record<string, () => Promise<boolean>> = {
  checkin: scenarioCheckin,
  "walkin-capacity": scenarioWalkinCapacity,
  "admit-decline": scenarioAdmitDecline,
  "general-cap": scenarioGeneralCap,
};

async function main(): Promise<void> {
  const required = process.env.PG_RACE_REQUIRED === "1";
  if (!enforcePgRaceGate("PG DOOR RACE", required)) return; // clean skip
  const mode = process.argv[2] ?? "all";
  const names = mode === "all" ? Object.keys(SCENARIOS) : [mode];
  let allPass = true;
  for (const name of names) {
    const fn = SCENARIOS[name];
    if (!fn) {
      console.error(
        `Unknown scenario: ${name} (checkin | walkin-capacity | admit-decline | general-cap | all)`,
      );
      process.exit(2);
    }
    const pass = await fn();
    allPass = allPass && pass;
    await closeDb();
  }
  console.log(allPass ? "PG DOOR RACE: ALL PASS" : "PG DOOR RACE: FAIL");
  process.exit(allPass ? 0 : 1);
}

main().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exit(1);
});
