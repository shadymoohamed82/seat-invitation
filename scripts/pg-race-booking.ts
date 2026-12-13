/**
 * Booking race proofs on REAL Postgres — Wave 5, Worker B (P0-2 + P0-3).
 *
 * pg-mem and SQLite CANNOT prove these races: SQLite serialises writers
 * with BEGIN IMMEDIATE, and pg-mem does not implement row locking, so on
 * either store the racy code looks safe. These scenarios therefore run
 * as separate OS processes (each with its own pg Pool, the way parallel
 * HTTP requests arrive) against an ISOLATED local Postgres 16 database —
 * never production, never Neon.
 *
 * Usage (one scenario, or `all`):
 *   DATABASE_URL=postgres://postgres:<password>@localhost:5432/seat_invitation_pgrace_b \
 *     npx tsx scripts/pg-race-booking.ts party
 *   DATABASE_URL=... npx tsx scripts/pg-race-booking.ts all
 *   npm run test:pg-race   (same, `all`; CI runs this against its
 *                           Postgres service — see .github/workflows/ci.yml)
 *
 * SAFETY GATE: main() refuses to run unless DATABASE_URL is a
 * postgres:// URL on localhost/127.0.0.1. Without DATABASE_URL the
 * data layer would silently fall back to SQLite and the "proof"
 * would prove nothing; against a remote host it could write race
 * fixtures into a real database. Both are refused before any work.
 *
 * Scenarios (required outcomes are stated in the code and the report):
 * - party: ONE guest, partySize=1, 10 workers each hold a DIFFERENT
 *   seat. Exactly 1 may win; the guest must end with exactly 1 held
 *   seat. (P0-2: the 24→1 test only proves same-seat contention.)
 * - hold-decline: N rounds; each round a fresh guest races hold vs
 *   decline. Final state must ALWAYS be: guest DECLINED, 0 held/booked
 *   seats, 0 bookings — whichever lands first, the decline wins.
 * - confirm-decline: fresh guest holds a seat, then races confirm vs
 *   decline. Same final invariant as hold-decline.
 * - confirm-decline-vip: fresh guest has a host-assigned (VIP) seat,
 *   then races confirm vs decline. Same final invariant. This is the
 *   sharp edge: confirm's assigned-seat path has no conditional
 *   UPDATE, so pre-fix a decline landing mid-confirm leaves the
 *   guest CONFIRMED with no seats and no bookings.
 * - double-confirm: fresh guest holds a seat, two confirms race.
 *   Final state must ALWAYS be: guest CONFIRMED, seat BOOKED, exactly
 *   1 booking row for the seat (both confirms succeeding is tolerated
 *   — confirming assigned seats is idempotent — but the rows must agree).
 * - change-decline: fresh guest CONFIRMED on one seat races
 *   changeSeatAndMeal (to a second seat) vs declineInvitation. Final
 *   state must ALWAYS be: guest DECLINED, 0 seats, 0 bookings.
 * - double-change: fresh guest CONFIRMED on two seats (partySize=2)
 *   races two changeSeatAndMeal calls to DISJOINT seat pairs. Final
 *   state must ALWAYS be: guest CONFIRMED, exactly 2 seats, exactly
 *   2 bookings, and every booking row points at a seat BOOKED by the
 *   guest (no booking pointing at a FREE seat, no double count).
 * - swap-decline: two CONFIRMED guests race swapGuestSeats vs a
 *   decline of one of them. Final state must ALWAYS be: the declined
 *   guest DECLINED with 0 seats/bookings, the other CONFIRMED with
 *   exactly 1 seat + 1 booking, and no seat left FREE with an owner
 *   or BOOKED by a DECLINED guest. A deadlock aborting the decline
 *   is a FAIL, not a pass.
 * - assign-decline: fresh INVITED guest races assignSeatToGuest vs
 *   declineInvitation. Final state must ALWAYS be: guest DECLINED,
 *   0 seats, 0 bookings — the assign must not resurrect them.
 *
 * The four new scenarios run IN-PROCESS (Promise.allSettled over
 * direct calls, sharing the pool — the way parallel HTTP requests
 * arrive on different pool clients). Separate OS processes add
 * ~100 ms of spawn jitter that dwarfs the ~10 ms race window and
 * hides the race: a first 25-round separate-process run of these
 * races "passed" 25/25, which proves nothing (security audit,
 * Phase 1). The older scenarios keep the spawn pattern.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDb, closeDb, nowIso, row } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/migrations";
import { ensureVenues } from "@/features/seating";
import { createEvent } from "../src/lib/events";
import { listSeats } from "@/features/seating";
import { saveGuests, getGuestByToken } from "../src/features/guests";
import {
  holdSeat,
  confirmBooking,
  declineInvitation,
  assignSeatToGuest,
  changeSeatAndMeal,
  swapGuestSeats,
} from "@/features/seating";
import { BookingError } from "@/lib/error-codes";

const HOLD_DECLINE_ROUNDS = 20;
const CONFIRM_DECLINE_ROUNDS = 15;
const CONFIRM_DECLINE_VIP_ROUNDS = 30;
const DOUBLE_CONFIRM_ROUNDS = 10;
const CHANGE_DECLINE_ROUNDS = 25;
const DOUBLE_CHANGE_ROUNDS = 15;
const SWAP_DECLINE_ROUNDS = 25;
const ASSIGN_DECLINE_ROUNDS = 20;
const PARTY_WORKERS = 10;

type WorkerResult = string;

function spawnWorker(args: string[]): Promise<WorkerResult> {
  const self = fileURLToPath(import.meta.url);
  const script = path.relative(process.cwd(), self);
  return new Promise<string>((resolve) => {
    const child = spawn("npx", ["tsx", script, ...args], {
      env: { ...process.env },
      cwd: process.cwd(),
    });
    let data = "";
    child.stdout.on("data", (d) => (data += d));
    child.stderr.on("data", () => {});
    child.on("close", () => resolve(data.trim().split("\n").pop() ?? ""));
  });
}

async function lookupGuest(token: string) {
  // The raced operation below must run exactly once, but the initial
  // lookup is just connection setup: a transient connect failure
  // (local PG SSL-handshake EOF under CPU pressure) retries here so
  // a harness flake never masquerades as a race outcome.
  let last: unknown;
  for (let i = 0; i < 3; i++) {
    try {
      const guest = await getGuestByToken(token);
      if (!guest) throw new Error("no guest");
      return guest;
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw last instanceof Error ? last : new Error("lookup failed");
}

async function workerHold(token: string, seatId: string): Promise<void> {
  try {
    const guest = await lookupGuest(token);
    await holdSeat(guest.id, seatId);
    console.log("WIN");
  } catch (err) {
    console.log(`LOSE:${err instanceof Error ? err.message : "error"}`);
  } finally {
    await closeDb();
  }
}

async function workerConfirm(token: string): Promise<void> {
  try {
    const guest = await lookupGuest(token);
    await confirmBooking(guest.id, "Meat", null);
    console.log("WIN");
  } catch (err) {
    const code = err instanceof BookingError ? err.code : "error";
    console.log(`LOSE:${code}:${err instanceof Error ? err.message : "error"}`);
  } finally {
    await closeDb();
  }
}

async function workerDecline(token: string): Promise<void> {
  try {
    const guest = await lookupGuest(token);
    await declineInvitation(guest.id);
    console.log("WIN");
  } catch (err) {
    console.log(`LOSE:${err instanceof Error ? err.message : "error"}`);
  } finally {
    await closeDb();
  }
}

interface FinalState {
  status: string;
  seats: number;
  bookings: number;
}

async function readFinalState(guestId: string, eventId: string): Promise<FinalState> {
  const db = await getDb();
  const guest = row<{ status: string }>(
    await db.prepare(`SELECT status FROM guests WHERE id = ?`).get(guestId),
  );
  const seats = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM seats WHERE event_id = ? AND (held_by_guest_id = ? OR booked_by_guest_id = ?) AND (status = 'BOOKED' OR (status = 'HELD' AND hold_expires_at > ?))`,
      )
      .get(eventId, guestId, guestId, nowIso()),
  );
  const bookings = row<{ n: number }>(
    await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE guest_id = ?`).get(guestId),
  );
  return {
    status: guest?.status ?? "MISSING",
    seats: seats?.n ?? -1,
    bookings: bookings?.n ?? -1,
  };
}

function declinedClean(s: FinalState): boolean {
  return s.status === "DECLINED" && s.seats === 0 && s.bookings === 0;
}

async function scenarioParty(): Promise<boolean> {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: "PG Party Race",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  const [guest] = await saveGuests(event.id, [{ name: "Party of One", partySize: 1 }]);
  const results = await Promise.all(
    seats.slice(0, PARTY_WORKERS).map((s) => spawnWorker(["hold", guest.token!, s.id])),
  );
  const final = await readFinalState(guest.id, event.id);
  const wins = results.filter((r) => r === "WIN").length;
  console.log(
    `[party] Workers: ${PARTY_WORKERS}, Winners: ${wins}, Seats held+booked for guest: ${final.seats}, Guest status: ${final.status}`,
  );
  console.log(`[party] Outcomes: ${results.join(" | ")}`);
  const pass = wins === 1 && final.seats === 1;
  console.log(pass ? "[party] PASS — exactly 1 hold, party size respected." : "[party] FAIL — guest over-booked (partySize=1, held=" + final.seats + ").");
  return pass;
}

async function scenarioHoldDecline(): Promise<boolean> {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: "PG Hold Decline Race",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  let bad = 0;
  for (let round = 0; round < HOLD_DECLINE_ROUNDS; round++) {
    const [guest] = await saveGuests(event.id, [{ name: `HD ${round}`, partySize: 1 }]);
    const seatId = seats[round].id;
    const [holdRes, declineRes] = await Promise.all([
      spawnWorker(["hold", guest.token!, seatId]),
      spawnWorker(["decline", guest.token!]),
    ]);
    const final = await readFinalState(guest.id, event.id);
    const ok = declinedClean(final);
    if (!ok) {
      bad++;
      console.log(
        `[hold-decline] round ${round} FAIL — hold=${holdRes} decline=${declineRes} final=${JSON.stringify(final)}`,
      );
    }
  }
  console.log(
    `[hold-decline] Rounds: ${HOLD_DECLINE_ROUNDS}, inconsistent finals: ${bad}`,
  );
  console.log(
    bad === 0
      ? "[hold-decline] PASS — every round ends DECLINED with no seats/bookings."
      : "[hold-decline] FAIL — decline did not win every round.",
  );
  return bad === 0;
}

async function scenarioConfirmDecline(vip: boolean): Promise<boolean> {
  const label = vip ? "confirm-decline-vip" : "confirm-decline";
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: `PG ${label} Race`,
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  let bad = 0;
  const rounds = vip ? CONFIRM_DECLINE_VIP_ROUNDS : CONFIRM_DECLINE_ROUNDS;
  for (let round = 0; round < rounds; round++) {
    const [guest] = await saveGuests(event.id, [{ name: `CD ${round}`, partySize: 1 }]);
    const seatId = seats[round].id;
    if (vip) {
      await assignSeatToGuest(event.id, guest.id, seatId, { vip: true });
    } else {
      await holdSeat(guest.id, seatId);
    }
    const [confirmRes, declineRes] = await Promise.all([
      spawnWorker(["confirm", guest.token!]),
      spawnWorker(["decline", guest.token!]),
    ]);
    const final = await readFinalState(guest.id, event.id);
    const ok = declinedClean(final);
    if (!ok) {
      bad++;
      console.log(
        `[${label}] round ${round} FAIL — confirm=${confirmRes} decline=${declineRes} final=${JSON.stringify(final)}`,
      );
    }
  }
  console.log(`[${label}] Rounds: ${rounds}, inconsistent finals: ${bad}`);
  console.log(
    bad === 0
      ? `[${label}] PASS — every round ends DECLINED with no seats/bookings.`
      : `[${label}] FAIL — guest/seat/booking rows disagree after the race.`,
  );
  return bad === 0;
}

async function scenarioDoubleConfirm(): Promise<boolean> {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: "PG Double Confirm Race",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  let bad = 0;
  for (let round = 0; round < DOUBLE_CONFIRM_ROUNDS; round++) {
    const [guest] = await saveGuests(event.id, [{ name: `DC ${round}`, partySize: 1 }]);
    const seatId = seats[round].id;
    await holdSeat(guest.id, seatId);
    const [c1, c2] = await Promise.all([
      spawnWorker(["confirm", guest.token!]),
      spawnWorker(["confirm", guest.token!]),
    ]);
    const final = await readFinalState(guest.id, event.id);
    const seatRow = row<{ status: string; booked_by_guest_id: string | null }>(
      await (await getDb())
        .prepare(`SELECT status, booked_by_guest_id FROM seats WHERE id = ?`)
        .get(seatId),
    );
    const ok =
      final.status === "CONFIRMED" &&
      final.seats === 1 &&
      final.bookings === 1 &&
      seatRow?.status === "BOOKED" &&
      seatRow?.booked_by_guest_id === guest.id;
    if (!ok) {
      bad++;
      console.log(
        `[double-confirm] round ${round} FAIL — confirm1=${c1} confirm2=${c2} final=${JSON.stringify(final)} seat=${JSON.stringify(seatRow)}`,
      );
    }
  }
  console.log(`[double-confirm] Rounds: ${DOUBLE_CONFIRM_ROUNDS}, inconsistent finals: ${bad}`);
  console.log(
    bad === 0
      ? "[double-confirm] PASS — every round ends CONFIRMED with exactly 1 booking."
      : "[double-confirm] FAIL — duplicate/missing booking rows after the race.",
  );
  return bad === 0;
}

const SCENARIOS: Record<string, () => Promise<boolean>> = {
  party: scenarioParty,
  "hold-decline": scenarioHoldDecline,
  "confirm-decline": () => scenarioConfirmDecline(false),
  "confirm-decline-vip": () => scenarioConfirmDecline(true),
  "double-confirm": scenarioDoubleConfirm,
  "change-decline": scenarioChangeDecline,
  "double-change": scenarioDoubleChange,
  "swap-decline": scenarioSwapDecline,
  "assign-decline": scenarioAssignDecline,
};

/* ---- In-process races (S-1): direct calls, Promise.allSettled ---- */

function codeOf(err: unknown): string {
  return err instanceof BookingError ? err.code : err instanceof Error ? err.message : "error";
}

/** Run one booking-engine call in-process; never throws — reports WIN/LOSE. */
async function attempt(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return "WIN";
  } catch (err) {
    return `LOSE:${codeOf(err)}`;
  }
}

/** Every booking row for the guest must point at a seat BOOKED by that guest. */
async function bookingsAgreeWithSeats(guestId: string): Promise<boolean> {
  const db = await getDb();
  const bad = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM bookings b
         JOIN seats s ON s.id = b.seat_id
         WHERE b.guest_id = ? AND NOT (s.status = 'BOOKED' AND s.booked_by_guest_id = ?)`,
      )
      .get(guestId, guestId),
  );
  return (bad?.n ?? -1) === 0;
}

/** No seat in the event is left FREE with an owner, or BOOKED by a DECLINED guest. */
async function noOrphanSeatOwners(eventId: string): Promise<boolean> {
  const db = await getDb();
  const bad = row<{ n: number }>(
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM seats s
         WHERE s.event_id = ?
           AND ((s.status = 'FREE' AND s.booked_by_guest_id IS NOT NULL)
             OR (s.status = 'BOOKED' AND s.booked_by_guest_id IN
                 (SELECT id FROM guests WHERE event_id = ? AND status = 'DECLINED')))`,
      )
      .get(eventId, eventId),
  );
  return (bad?.n ?? -1) === 0;
}

async function scenarioChangeDecline(): Promise<boolean> {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: "PG Change Decline Race",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  let bad = 0;
  for (let round = 0; round < CHANGE_DECLINE_ROUNDS; round++) {
    const [guest] = await saveGuests(event.id, [{ name: `CD ${round}`, partySize: 1 }]);
    const from = seats[round * 2].id;
    const to = seats[round * 2 + 1].id;
    await holdSeat(guest.id, from);
    await confirmBooking(guest.id, "Meat", null);
    const [changeRes, declineRes] = await Promise.all([
      attempt(() => changeSeatAndMeal(guest.id, [to], "Meat dish")),
      attempt(() => declineInvitation(guest.id)),
    ]);
    const final = await readFinalState(guest.id, event.id);
    const ok = declinedClean(final) && (await bookingsAgreeWithSeats(guest.id));
    if (!ok) {
      bad++;
      console.log(
        `[change-decline] round ${round} FAIL — change=${changeRes} decline=${declineRes} final=${JSON.stringify(final)}`,
      );
    }
  }
  console.log(`[change-decline] Rounds: ${CHANGE_DECLINE_ROUNDS}, inconsistent finals: ${bad}`);
  console.log(
    bad === 0
      ? "[change-decline] PASS — every round ends DECLINED with no seats/bookings."
      : "[change-decline] FAIL — guest/seat/booking rows disagree after the race.",
  );
  return bad === 0;
}

async function scenarioDoubleChange(): Promise<boolean> {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: "PG Double Change Race",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  let bad = 0;
  for (let round = 0; round < DOUBLE_CHANGE_ROUNDS; round++) {
    const [guest] = await saveGuests(event.id, [{ name: `DC ${round}`, partySize: 2 }]);
    const base = round * 6;
    const from = [seats[base].id, seats[base + 1].id];
    const toA = [seats[base + 2].id, seats[base + 3].id];
    const toB = [seats[base + 4].id, seats[base + 5].id];
    await holdSeat(guest.id, from[0]);
    await holdSeat(guest.id, from[1]);
    await confirmBooking(guest.id, "Meat", null);
    const [c1, c2] = await Promise.all([
      attempt(() => changeSeatAndMeal(guest.id, toA, "Meat dish")),
      attempt(() => changeSeatAndMeal(guest.id, toB, "Meat dish")),
    ]);
    const final = await readFinalState(guest.id, event.id);
    const ok =
      final.status === "CONFIRMED" &&
      final.seats === 2 &&
      final.bookings === 2 &&
      (await bookingsAgreeWithSeats(guest.id));
    if (!ok) {
      bad++;
      console.log(
        `[double-change] round ${round} FAIL — change1=${c1} change2=${c2} final=${JSON.stringify(final)}`,
      );
    }
  }
  console.log(`[double-change] Rounds: ${DOUBLE_CHANGE_ROUNDS}, inconsistent finals: ${bad}`);
  console.log(
    bad === 0
      ? "[double-change] PASS — every round ends CONFIRMED with exactly 2 seats and 2 bookings."
      : "[double-change] FAIL — duplicate/missing booking rows after the race.",
  );
  return bad === 0;
}

async function scenarioSwapDecline(): Promise<boolean> {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: "PG Swap Decline Race",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  let bad = 0;
  for (let round = 0; round < SWAP_DECLINE_ROUNDS; round++) {
    const [guestA, guestB] = await saveGuests(event.id, [
      { name: `SD-A ${round}`, partySize: 1 },
      { name: `SD-B ${round}`, partySize: 1 },
    ]);
    const seatA = seats[round * 2].id;
    const seatB = seats[round * 2 + 1].id;
    await holdSeat(guestA.id, seatA);
    await confirmBooking(guestA.id, "Meat", null);
    await holdSeat(guestB.id, seatB);
    await confirmBooking(guestB.id, "Meat", null);
    const [swapRes, declineRes] = await Promise.all([
      attempt(() => swapGuestSeats(event.id, guestA.id, guestB.id)),
      attempt(() => declineInvitation(guestA.id)),
    ]);
    const finalA = await readFinalState(guestA.id, event.id);
    const finalB = await readFinalState(guestB.id, event.id);
    const ok =
      declinedClean(finalA) &&
      finalB.status === "CONFIRMED" &&
      finalB.seats === 1 &&
      finalB.bookings === 1 &&
      (await bookingsAgreeWithSeats(guestB.id)) &&
      (await noOrphanSeatOwners(event.id));
    if (!ok) {
      bad++;
      console.log(
        `[swap-decline] round ${round} FAIL — swap=${swapRes} decline=${declineRes} finalA=${JSON.stringify(finalA)} finalB=${JSON.stringify(finalB)}`,
      );
    }
  }
  console.log(`[swap-decline] Rounds: ${SWAP_DECLINE_ROUNDS}, inconsistent finals: ${bad}`);
  console.log(
    bad === 0
      ? "[swap-decline] PASS — every round ends with A DECLINED clean and B CONFIRMED on exactly 1 seat."
      : "[swap-decline] FAIL — guest/seat/booking rows disagree after the race.",
  );
  return bad === 0;
}

async function scenarioAssignDecline(): Promise<boolean> {
  await migrateDatabase();
  await ensureVenues();
  const event = await createEvent({
    name: "PG Assign Decline Race",
    date: "2027-03-12T19:00:00",
    venueId: "grand-hall",
  });
  const seats = await listSeats(event.id);
  let bad = 0;
  for (let round = 0; round < ASSIGN_DECLINE_ROUNDS; round++) {
    const [guest] = await saveGuests(event.id, [{ name: `AD ${round}`, partySize: 1 }]);
    const seatId = seats[round].id;
    const [assignRes, declineRes] = await Promise.all([
      attempt(() => assignSeatToGuest(event.id, guest.id, seatId)),
      attempt(() => declineInvitation(guest.id)),
    ]);
    const final = await readFinalState(guest.id, event.id);
    const ok = declinedClean(final);
    if (!ok) {
      bad++;
      console.log(
        `[assign-decline] round ${round} FAIL — assign=${assignRes} decline=${declineRes} final=${JSON.stringify(final)}`,
      );
    }
  }
  console.log(`[assign-decline] Rounds: ${ASSIGN_DECLINE_ROUNDS}, inconsistent finals: ${bad}`);
  console.log(
    bad === 0
      ? "[assign-decline] PASS — every round ends DECLINED with no seats/bookings."
      : "[assign-decline] FAIL — declined guest was resurrected with a seat/booking.",
  );
  return bad === 0;
}

function assertLocalPostgres(): void {
  const url = process.env.DATABASE_URL;
  let host = "";
  try {
    const parsed = new URL(url ?? "");
    if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") throw new Error("protocol");
    host = parsed.hostname;
  } catch {
    console.error(
      "REFUSING: DATABASE_URL must be a postgres:// URL on localhost (scratch/CI Postgres only). " +
        "Unset would fall back to SQLite and prove nothing; remote could be a real database.",
    );
    process.exit(2);
  }
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    console.error(`REFUSING: DATABASE_URL host '${host}' is not localhost — race fixtures never run against a remote database.`);
    process.exit(2);
  }
}

async function main(): Promise<void> {
  assertLocalPostgres();
  const mode = process.argv[2];
  if (mode === "hold" || mode === "confirm" || mode === "decline") {
    if (mode === "hold") await workerHold(process.argv[3], process.argv[4]);
    else if (mode === "confirm") await workerConfirm(process.argv[3]);
    else await workerDecline(process.argv[3]);
    return;
  }
  const names =
    mode === "all" ? Object.keys(SCENARIOS) : [mode];
  let allPass = true;
  for (const name of names) {
    const fn = SCENARIOS[name];
    if (!fn) {
      console.error(`Unknown scenario: ${name} (party | hold-decline | confirm-decline | confirm-decline-vip | double-confirm | change-decline | double-change | swap-decline | assign-decline | all)`);
      process.exit(2);
    }
    // Fresh DB state per scenario is unnecessary — each scenario makes
    // its own event — but the connection must be reset between them
    // so the next scenario re-opens against the same database cleanly.
    const pass = await fn();
    allPass = allPass && pass;
    await closeDb();
  }
  console.log(allPass ? "PG BOOKING RACE: ALL PASS" : "PG BOOKING RACE: FAIL");
  process.exit(allPass ? 0 : 1);
}

main().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exit(1);
});
