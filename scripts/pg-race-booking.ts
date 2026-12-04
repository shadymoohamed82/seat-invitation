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
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDb, closeDb, nowIso, row } from "../src/lib/db";
import { migrateDatabase } from "../src/lib/migrations";
import { ensureVenues } from "../src/lib/venues";
import { createEvent, listSeats } from "../src/lib/events";
import { saveGuests, getGuestByToken } from "../src/lib/guests";
import {
  holdSeat,
  confirmBooking,
  declineInvitation,
  assignSeatToGuest,
  BookingError,
} from "../src/lib/booking";

const HOLD_DECLINE_ROUNDS = 20;
const CONFIRM_DECLINE_ROUNDS = 15;
const CONFIRM_DECLINE_VIP_ROUNDS = 30;
const DOUBLE_CONFIRM_ROUNDS = 10;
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
};

async function main(): Promise<void> {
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
      console.error(`Unknown scenario: ${name} (party | hold-decline | confirm-decline | confirm-decline-vip | double-confirm | all)`);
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
